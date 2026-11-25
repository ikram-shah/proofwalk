@file:OptIn(PublicPreviewAPI::class)

package dev.elementcall.app.ai

import com.google.firebase.Firebase
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.InferenceSource
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.JsonSchema
import com.google.firebase.ai.type.PublicPreviewAPI
import com.google.firebase.ai.type.content
import com.google.firebase.ai.type.generationConfig
import dev.elementcall.core.CloudKind
import dev.elementcall.core.ImagePart
import dev.elementcall.core.InferenceMode
import dev.elementcall.core.InferenceProvider
import dev.elementcall.core.InferenceResult
import dev.elementcall.core.MaskedText
import com.google.firebase.ai.InferenceMode as FbMode

/** Cloud answer cap (spec.json cloudMaxOutputTokens): cloud Gemini gets cut off at the 32-token on-device cap. */
const val CLOUD_MAX_OUTPUT_TOKENS = 128

data class AiConfig(val modelRoutine: String, val modelReview: String, val maxOutputTokens: Int)

/**
 * Firebase AI Logic hybrid on Android (kept compiling; the demo runs on iPhone).
 * Element call: PREFER_ON_DEVICE (Gemini Nano via AICore), SDK falls back to the cloud. Cloud work: ONLY_IN_CLOUD, MaskedText only.
 */
class FirebaseHybridProvider(private val cfg: AiConfig) : InferenceProvider {
    override val name = "FIREBASE"
    private val ai = Firebase.ai(backend = GenerativeBackend.googleAI())
    private fun model(mode: FbMode, name: String, maxOut: Int): GenerativeModel = ai.generativeModel(
        modelName = name,
        generationConfig = generationConfig { maxOutputTokens = maxOf(maxOut, CLOUD_MAX_OUTPUT_TOKENS); temperature = 0.1f; responseMimeType = "application/json" },
        onDeviceConfig = OnDeviceConfig(mode = mode, maxOutputTokens = cfg.maxOutputTokens),
    )
    private val hybrid by lazy { model(FbMode.PREFER_ON_DEVICE, cfg.modelRoutine, cfg.maxOutputTokens) }
    private val onDeviceOnly by lazy { model(FbMode.ONLY_ON_DEVICE, cfg.modelRoutine, cfg.maxOutputTokens) }
    private val cloudRoutine by lazy { model(FbMode.ONLY_IN_CLOUD, cfg.modelRoutine, cfg.maxOutputTokens) }
    private val cloudReview by lazy { model(FbMode.ONLY_IN_CLOUD, cfg.modelReview, 4096) }

    /** spec/schema.ondevice.json: {"d","cs","q","m"}, about 20 tokens. */
    private val schema: JsonSchema<*> by lazy {
        JsonSchema.obj(mapOf(
            "d" to JsonSchema.string("Defect id from the card, or 0"),
            "cs" to JsonSchema.integer("Condition state 1-4"),
            "q" to JsonSchema.double("Quantity in the element unit, or null", true),
            "m" to JsonSchema.array(JsonSchema.integer("Evidence id"), "Evidence ids still missing"),
        ))
    }

    override suspend fun call(prompt: String, note: String, mode: InferenceMode): InferenceResult {
        val m = when (mode) { InferenceMode.ONLY_IN_CLOUD -> cloudRoutine; InferenceMode.ONLY_ON_DEVICE -> onDeviceOnly; else -> hybrid }
        val t0 = System.nanoTime()
        val r = m.generateObject(schema, prompt).response
        val onDevice = r.inferenceSource == InferenceSource.ON_DEVICE
        // Provenance is read from the SDK response, never hardcoded.
        return InferenceResult(r.text ?: "", if (onDevice) "ON_DEVICE" else "IN_CLOUD", r.modelVersion ?: if (onDevice) "gemini-nano (AICore)" else cfg.modelRoutine,
            (System.nanoTime() - t0) / 1_000_000, if (onDevice) 0 else prompt.toByteArray().size, "FIREBASE")
    }

    override suspend fun cloud(payload: MaskedText, kind: CloudKind, image: ImagePart?): InferenceResult {
        val t0 = System.nanoTime()
        val r = cloudReview.generateContent(content { if (image != null && kind == CloudKind.RECHECK) inlineData(image.bytes, image.mimeType); text(payload.value) })
        return InferenceResult(r.text ?: "", "IN_CLOUD", r.modelVersion ?: cfg.modelReview, (System.nanoTime() - t0) / 1_000_000, payload.value.toByteArray().size, "FIREBASE")
    }
}
