package dev.elementcall.core

import kotlinx.serialization.json.*
import java.security.MessageDigest

enum class InferenceMode { PREFER_ON_DEVICE, ONLY_ON_DEVICE, ONLY_IN_CLOUD, PREFER_IN_CLOUD }
enum class CloudKind { RECHECK, RECORD, COMPILE }
class ImagePart(val mimeType: String, val bytes: ByteArray)
data class InferenceResult(val json: String, val source: String, val modelId: String, val latencyMs: Long, val bytesSent: Int, val providerName: String)

/** Same interface on every platform. */
interface InferenceProvider {
    val name: String
    /** The on-device element call (hybrid: PREFER_ON_DEVICE). */
    suspend fun call(prompt: String, note: String, mode: InferenceMode): InferenceResult
    /** Cloud-only work; MaskedText only, so unmasked notes cannot reach it by construction. */
    suspend fun cloud(payload: MaskedText, kind: CloudKind, image: ImagePart? = null): InferenceResult
}

fun sha256(s: String): String = MessageDigest.getInstance("SHA-256").digest(s.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
fun fixtureKey(promptVersion: String, model: String, input: String) = sha256("$promptVersion\n$model\n$input")

data class FixtureRecord(val key: String, val promptVersion: String, val model: String, val source: String, val json: String, val latencyMs: Long)

/** Replays recorded responses keyed by sha256(promptVersion + model + input). Throws on a miss. */
class FixtureProvider(records: List<FixtureRecord>, private val promptVersion: String, private val routineModel: String, private val reviewModel: String) : InferenceProvider {
    override val name = "FIXTURE"
    private val byKey = records.associateBy { it.key }
    fun has(input: String, cloud: Boolean = false) = byKey.containsKey(fixtureKey(promptVersion, if (cloud) reviewModel else routineModel, input))
    private fun get(model: String, input: String): InferenceResult {
        val r = byKey[fixtureKey(promptVersion, model, input)] ?: throw IllegalStateException("fixture miss")
        return InferenceResult(r.json, "FIXTURE", "${r.model} (recorded ${r.source})", r.latencyMs, 0, "FIXTURE")
    }
    override suspend fun call(prompt: String, note: String, mode: InferenceMode) = get(routineModel, prompt)
    override suspend fun cloud(payload: MaskedText, kind: CloudKind, image: ImagePart?) = get(reviewModel, payload.value)
    companion object {
        fun parse(json: String): List<FixtureRecord> = Json.parseToJsonElement(json).jsonArray.map { val o = it.jsonObject
            FixtureRecord(o.s("key"), o.s("promptVersion"), o.s("model"), o.s("source"), o.s("json"), o["latencyMs"]!!.jsonPrimitive.long) }
    }
}

/** Code-only answers in the model's format. Labelled MOCK; never passes for a model. */
class MockProvider(private val caller: Caller) : InferenceProvider {
    override val name = "MOCK"
    private val modelId = caller.spec.mock.s("modelId")

    /** Rebuild the card the prompt carries (pack, element, unit, total, defects, fracture flag). */
    fun cardFromPrompt(prompt: String): Card? {
        val pk = PACK.find(prompt) ?: return null; val el = ELEMENT.find(prompt) ?: return null
        val ids = DEFECT.findAll(prompt).map { it.groupValues[1] }.toList()
        val card = try { caller.cards.compile(pk.groupValues[1], CardInput("", "", el.groupValues[1], el.groupValues[4].toDoubleOrNull() ?: 0.0, el.groupValues[5] == "yes", null, emptyList())) } catch (e: Exception) { return null }
        return card.copy(defects = card.defects.filter { it.id in ids })
    }
    fun mockCall(prompt: String, note: String): JsonObject {
        val card = cardFromPrompt(prompt) ?: return ModelCall("0", 1, null, emptyList()).json()
        val r = caller.call(card, note, null)
        return ModelCall(r.defect ?: "0", r.cs ?: 1, r.q, r.checklist.filter { !it.present }.map { it.id }).json()
    }
    private fun section(text: String, start: String, end: String): String {
        val a = text.indexOf(start); if (a < 0) return ""
        val b = text.indexOf(end, a + start.length)
        return (if (b < 0) text.substring(a + start.length) else text.substring(a + start.length, b)).trim()
    }
    /** Re-runs the code call on the note and disagrees only when words or numbers support a higher state than the field call. */
    fun mockRecheck(payload: String): JsonObject {
        val call = try { Json.parseToJsonElement(section(payload, "FIELD CALL:\n", "\nNOTE (masked):")) as? JsonObject } catch (e: Exception) { null } ?: JsonObject(emptyMap())
        val note = section(payload, "NOTE (masked):\n", "\nFULL MANUAL TEXT:")
        fun out(v: String, d: String?, cs: Int?, reason: String, used: List<String>) = obj("v" to js(v), "d" to js(d), "cs" to jn(cs), "q" to JsonNull, "reason" to js(reason), "used" to arr(used.map { js(it) }))
        val pk = call.sOrNull("pack"); val el = call.sOrNull("element")
        val card = (if (pk != null && el != null) try { caller.cards.compile(pk, CardInput("", "", el, 0.0, false, null, emptyList())) } catch (e: Exception) { null } else null)
            ?: return out("UNSURE", null, null, "MOCK: field call not readable.", listOf("note"))
        val r = caller.call(card, note, null)
        val floor = maxOf(r.measured?.cs ?: 0, r.cue?.cs ?: 0)
        val fc = intOf(call["cs"])
        if (floor > 0 && fc != null && floor > fc) return out("DISAGREE", r.defect, floor, "MOCK: the note supports ${listOfNotNull(r.measured?.why, r.cue?.why).joinToString("; ")}, above the field call.", listOf("note", "manual"))
        return out("AGREE", null, null, "MOCK: rule-based re-read of the note found nothing higher.", listOf("note", "manual"))
    }
    fun mockCloud(payload: String, kind: CloudKind): JsonObject = when (kind) {
        CloudKind.RECHECK -> mockRecheck(payload)
        CloudKind.RECORD -> obj("issues" to JsonArray(emptyList()), "narrative" to js("MOCK: no model was called. Code record checks ran on the phone."))
        CloudKind.COMPILE -> { val a = payload.indexOf('{'); val b = payload.indexOf("\nFULL MANUAL TEXT"); try { Json.parseToJsonElement(payload.substring(a, b).trim()).jsonObject } catch (e: Exception) { JsonObject(emptyMap()) } }
    }
    override suspend fun call(prompt: String, note: String, mode: InferenceMode) = InferenceResult(stringify(mockCall(prompt, note)), "MOCK", modelId, 0, 0, "MOCK")
    override suspend fun cloud(payload: MaskedText, kind: CloudKind, image: ImagePart?) = InferenceResult(stringify(mockCloud(payload.value, kind)), "MOCK", modelId, 0, 0, "MOCK")
    companion object {
        private val PACK = Regex("^PACK (\\S+)", RegexOption.MULTILINE)
        private val ELEMENT = Regex("^ELEMENT (\\S+) (.*?) \\| unit (\\S+) \\| total ([0-9.]+) \\| fracture critical: (yes|no)$", RegexOption.MULTILINE)
        private val DEFECT = Regex("^DEFECT (\\S+) ", RegexOption.MULTILINE)
    }
}

data class RunResult(val status: String, val prompt: BuiltCallPrompt, val inference: InferenceResult?, val rawText: String, val schemaValid: Boolean, val parseErrors: List<String>, val result: CallResult, val error: String?)

/** Live checklist (every keystroke) and the on-device call (on a pause or sentence end). */
class Engine(val spec: Spec) {
    val caller = Caller(spec); val prompts = Prompts(caller); val cloud = Cloud(spec); val records = Records(spec); val mask = Mask(spec)
    fun live(card: Card, note: String, attachments: List<String> = emptyList()) = caller.call(card, note, null, attachments)
    suspend fun run(card: Card, note: String, provider: InferenceProvider, attachments: List<String> = emptyList(), mode: InferenceMode = InferenceMode.PREFER_ON_DEVICE): RunResult {
        val prompt = prompts.build(card, note)
        fun fallback(status: String, err: String) = RunResult(status, prompt, null, "", false, emptyList(), caller.call(card, note, null, attachments), err)
        if (prompt.budget.status == "NOTE_TOO_LONG") return fallback("NOTE_TOO_LONG", "note too long for one element call")
        if (prompt.budget.status != "OK") return fallback("ERROR", prompt.budget.status)
        val inf = try { provider.call(prompt.text, note, mode) } catch (e: Exception) { return fallback("ERROR", e.message ?: e.toString()) }
        val parsed = parseCall(inf.json)
        return RunResult("OK", prompt, inf, inf.json, parsed.ok, parsed.errors, caller.call(card, note, parsed.call, attachments), null)
    }
}
