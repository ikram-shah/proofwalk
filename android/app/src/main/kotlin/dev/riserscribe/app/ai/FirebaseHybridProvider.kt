@file:OptIn(PublicPreviewAPI::class)

package dev.riserscribe.app.ai

import com.google.firebase.Firebase
import com.google.firebase.ai.DownloadStatus
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.InferenceSource
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.OnDeviceModelStatus
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.JsonSchema
import com.google.firebase.ai.type.PublicPreviewAPI
import com.google.firebase.ai.type.generationConfig
import dev.riserscribe.core.InferenceMode
import dev.riserscribe.core.InferenceProvider
import dev.riserscribe.core.InferenceResult
import dev.riserscribe.core.MaskedText
import dev.riserscribe.core.ReviewKind
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import com.google.firebase.ai.InferenceMode as FbMode

/** Values from Remote Config (with the same in-app defaults as spec/remoteconfig.defaults.json). */
data class AiConfig(val modelRoutine: String, val modelReview: String, val maxOutputTokens: Int)

/**
 * Real Firebase AI Logic hybrid calls (section 9.4).
 * Structuring: PREFER_ON_DEVICE (Gemini Nano via AICore), SDK falls back to the cloud model when on-device is unavailable.
 * Review: separate ONLY_IN_CLOUD instance; accepts MaskedText only.
 */
class FirebaseHybridProvider(private val cfg: AiConfig) : InferenceProvider {
    override val name = "FIREBASE"
    private val ai = Firebase.ai(backend = GenerativeBackend.googleAI())

    private val _status = MutableStateFlow("UNKNOWN")
    /** On-device model status for Settings and the banner: UNAVAILABLE, DOWNLOADABLE, DOWNLOADING n%, AVAILABLE. */
    val onDeviceStatus: StateFlow<String> = _status
    /** Set after PER_APP_BATTERY_USE_QUOTA_EXCEEDED: structuring goes to the cloud for the rest of the session (visible notice). */
    val cloudForSession = MutableStateFlow(false)

    private fun model(mode: FbMode, name: String, maxOut: Int): GenerativeModel = ai.generativeModel(
        modelName = name,
        generationConfig = generationConfig { maxOutputTokens = maxOut; temperature = 0.1f; responseMimeType = "application/json" },
        onDeviceConfig = OnDeviceConfig(mode = mode, maxOutputTokens = cfg.maxOutputTokens),
    )
    private val hybrid by lazy { model(FbMode.PREFER_ON_DEVICE, cfg.modelRoutine, cfg.maxOutputTokens) }
    private val onDeviceOnly by lazy { model(FbMode.ONLY_ON_DEVICE, cfg.modelRoutine, cfg.maxOutputTokens) }
    private val cloudRoutine by lazy { model(FbMode.ONLY_IN_CLOUD, cfg.modelRoutine, cfg.maxOutputTokens) }
    private val cloudReview by lazy { model(FbMode.ONLY_IN_CLOUD, cfg.modelReview, 2048) }

    /** Compact on-device schema (spec/schema.ondevice.json) for structured output. */
    private val schema: JsonSchema<*> by lazy {
        val finding = JsonSchema.obj(mapOf(
            "comp" to JsonSchema.enumeration(listOf("sprinkler_head", "control_valve", "flow_switch", "tamper_switch", "fdc", "gauge", "piping", "hanger", "drain", "spare_cabinet", "pump", "other")),
            "loc" to JsonSchema.string("Location, 6 words max"),
            "cls" to JsonSchema.enumeration(listOf("impairment", "critical", "noncritical", "observation")),
            "rule" to JsonSchema.string("One rule-line ID from the provided list"),
            "text" to JsonSchema.string("Draft entry, 20 words max"),
            "ask" to JsonSchema.string("One follow-up question or null", true),
        ))
        JsonSchema.obj(mapOf("f" to JsonSchema.array(finding, "At most 3 findings", false, null, 0, 3)))
    }

    /** checkStatus at app start; download if DOWNLOADABLE, with progress. */
    suspend fun prepare() {
        val ext = hybrid.onDeviceExtension ?: run { _status.value = "UNAVAILABLE (no on-device extension)"; return }
        when (val s = runCatching { ext.checkStatus() }.getOrElse { _status.value = "UNAVAILABLE (${it.javaClass.simpleName})"; return }) {
            OnDeviceModelStatus.DOWNLOADABLE -> ext.download().collect { d ->
                _status.value = when (d) {
                    is DownloadStatus.DownloadInProgress -> "DOWNLOADING"
                    is DownloadStatus.DownloadCompleted -> "AVAILABLE"
                    is DownloadStatus.DownloadFailed -> "DOWNLOAD FAILED"
                    else -> "DOWNLOADING"
                }
            }
            else -> _status.value = s.toString()
        }
    }

    /** Called when the Walk screen opens. */
    suspend fun warmUp() { runCatching { hybrid.onDeviceExtension?.warmUp() } }

    override suspend fun structure(prompt: String, note: String, mode: InferenceMode): InferenceResult {
        val m = when {
            cloudForSession.value || mode == InferenceMode.ONLY_IN_CLOUD -> cloudRoutine
            mode == InferenceMode.ONLY_ON_DEVICE -> onDeviceOnly
            else -> hybrid
        }
        val backoff = longArrayOf(500, 1000, 2000, 4000)
        var attempt = 0
        while (true) {
            val t0 = System.nanoTime()
            try {
                val r = m.generateObject(schema, prompt).response
                val onDevice = r.inferenceSource == InferenceSource.ON_DEVICE
                // Provenance is read from the SDK response, never hardcoded (D8).
                return InferenceResult(
                    json = r.text ?: "", source = if (onDevice) "ON_DEVICE" else "IN_CLOUD",
                    modelId = r.modelVersion ?: if (onDevice) "gemini-nano (AICore)" else cfg.modelRoutine,
                    latencyMs = (System.nanoTime() - t0) / 1_000_000, bytesSent = if (onDevice) 0 else prompt.toByteArray().size, providerName = "FIREBASE",
                )
            } catch (e: Exception) {
                when (OnDeviceErrors.code(e)) {
                    OnDeviceErrors.BUSY -> if (attempt < backoff.size) { delay(backoff[attempt++]); continue } else if (mode != InferenceMode.ONLY_ON_DEVICE) return structure(prompt, note, InferenceMode.ONLY_IN_CLOUD) else throw e
                    OnDeviceErrors.BATTERY_QUOTA -> { cloudForSession.value = true; if (mode != InferenceMode.ONLY_ON_DEVICE) return structure(prompt, note, InferenceMode.ONLY_IN_CLOUD) else throw e }
                    else -> throw e
                }
            }
        }
    }

    override suspend fun review(masked: MaskedText, kind: ReviewKind): InferenceResult {
        val t0 = System.nanoTime()
        val r = cloudReview.generateContent(masked.value)
        return InferenceResult(r.text ?: "", "IN_CLOUD", r.modelVersion ?: cfg.modelReview, (System.nanoTime() - t0) / 1_000_000, masked.value.toByteArray().size, "FIREBASE")
    }
}

/** Reads ML Kit GenAI error codes from the cause chain without a compile-time dependency on ML Kit. */
object OnDeviceErrors {
    const val BUSY = "BUSY"; const val BATTERY_QUOTA = "PER_APP_BATTERY_USE_QUOTA_EXCEEDED"
    fun code(e: Throwable): String? {
        var t: Throwable? = e
        while (t != null) {
            if (t.javaClass.name == "com.google.mlkit.genai.common.GenAiException") {
                val c = runCatching { t.javaClass.getMethod("getErrorCode").invoke(t) as Int }.getOrNull()
                val busy = runCatching { t.javaClass.getField("BUSY").getInt(null) }.getOrNull()
                val quota = runCatching { t.javaClass.getField("PER_APP_BATTERY_USE_QUOTA_EXCEEDED").getInt(null) }.getOrNull()
                if (c != null && c == busy) return BUSY
                if (c != null && c == quota) return BATTERY_QUOTA
            }
            val m = t.message ?: ""
            if (m.contains("BUSY")) return BUSY
            if (m.contains("BATTERY_USE_QUOTA")) return BATTERY_QUOTA
            t = t.cause
        }
        return null
    }
}
