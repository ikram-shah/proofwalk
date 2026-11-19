package dev.riserscribe.core

import kotlinx.serialization.json.*
import java.security.MessageDigest

enum class InferenceMode { PREFER_ON_DEVICE, ONLY_ON_DEVICE, ONLY_IN_CLOUD, PREFER_IN_CLOUD }
enum class ReviewKind { SECOND_OPINION, CLOSE_CHECK }
data class InferenceResult(val json: String, val source: String, val modelId: String, val latencyMs: Long, val bytesSent: Int, val providerName: String)

/** Same interface on every platform (section 5.3). */
interface InferenceProvider {
    val name: String
    suspend fun structure(prompt: String, note: String, mode: InferenceMode): InferenceResult
    suspend fun review(masked: MaskedText, kind: ReviewKind): InferenceResult
}

fun sha256(s: String): String = MessageDigest.getInstance("SHA-256").digest(s.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
fun fixtureKey(promptVersion: String, model: String, input: String) = sha256("$promptVersion\n$model\n$input")

data class FixtureRecord(val key: String, val promptVersion: String, val model: String, val source: String, val json: String, val latencyMs: Long)

/** Replays recorded responses keyed by sha256(promptVersion + model + input). Throws on a miss. */
class FixtureProvider(records: List<FixtureRecord>, private val promptVersion: String, private val routineModel: String, private val reviewModel: String) : InferenceProvider {
    override val name = "FIXTURE"
    private val byKey = records.associateBy { it.key }
    fun has(input: String, review: Boolean = false) = byKey.containsKey(fixtureKey(promptVersion, if (review) reviewModel else routineModel, input))
    private fun get(model: String, input: String): InferenceResult {
        val r = byKey[fixtureKey(promptVersion, model, input)] ?: throw IllegalStateException("fixture miss")
        return InferenceResult(r.json, "FIXTURE", "${r.model} (recorded ${r.source})", r.latencyMs, 0, "FIXTURE")
    }
    override suspend fun structure(prompt: String, note: String, mode: InferenceMode) = get(routineModel, prompt)
    override suspend fun review(masked: MaskedText, kind: ReviewKind) = get(reviewModel, masked.value)

    companion object {
        fun parse(json: String): List<FixtureRecord> = Json.parseToJsonElement(json).jsonArray.map {
            val o = it.jsonObject; FixtureRecord(o.s("key"), o.s("promptVersion"), o.s("model"), o.s("source"), o.s("json"), o["latencyMs"]!!.jsonPrimitive.long)
        }
    }
}

/** Deterministic, rule-based, schema-valid output. Labelled MOCK in the HUD; never passes for a model. */
class MockProvider(private val spec: Spec) : InferenceProvider {
    override val name = "MOCK"
    private val text = Text(spec); private val guard = Guard(spec, text)
    private val rules = spec.mock["rules"]!!.jsonArray.map { val o = it.jsonObject; o.strList("all").map { r -> Regex(r) } to o.s("rule") }
    private val locRe = Regex(spec.mock.s("locationRegex"))
    private val ask = spec.mock.s("impairmentAsk")
    private val catToRule = spec.components["guardCategoryToRule"]!!.jsonObject.mapValues { it.value.jsonPrimitive.content }

    fun structureNote(note: String): JsonObject {
        val f = ArrayList<JsonObject>()
        val raw = note.split(Regex("[.;!?\\n]"))
        val lower = note.lowercase()
        val techRestored = lower.contains("tech answer: restored") || lower.contains("tech answer: closed for test")
        Text.splitSentences(text.preNormalize(note), spec.guard.s("sentenceSplit")).forEachIndexed { i, s ->
            if (f.size >= spec.maxFindings) return@forEachIndexed
            val norm = text.tokens(s).joinToString(" ")
            if (norm.isEmpty()) return@forEachIndexed
            val g = guard.sentence(s, i)
            if (g != null && g.state == "AMBIGUOUS" && techRestored) return@forEachIndexed
            val ruleId = when {
                g != null && (g.state == "ACTIVE" || g.state == "AMBIGUOUS") -> catToRule[guard.categoryOf(g.subject)]
                g != null && g.state == "RESTORED_OR_TEST" -> return@forEachIndexed
                else -> rules.firstOrNull { (res, _) -> res.all { it.containsMatchIn(norm) } }?.second
            }
            val rule = ruleId?.let { spec.rule(it) } ?: return@forEachIndexed
            val loc = (locRe.find(s.lowercase())?.groupValues?.get(1) ?: "").split(" ").take(6).joinToString(" ")
            val words = (raw.getOrNull(i) ?: s).trim().split(Regex("\\s+")).take(20).joinToString(" ")
            f.add(buildJsonObject {
                put("comp", rule.component); put("loc", loc); put("cls", rule.cls); put("rule", rule.id)
                put("text", words.replaceFirstChar { it.uppercase() }); put("ask", if (rule.cls == "impairment") JsonPrimitive(ask) else JsonNull)
            })
        }
        return buildJsonObject { put("f", JsonArray(f)) }
    }

    override suspend fun structure(prompt: String, note: String, mode: InferenceMode): InferenceResult {
        val t0 = System.nanoTime()
        val json = structureNote(note).toString()
        return InferenceResult(json, "MOCK", "mock-rules-v1", (System.nanoTime() - t0) / 1_000_000, 0, "MOCK")
    }

    override suspend fun review(masked: MaskedText, kind: ReviewKind): InferenceResult {
        val out = if (kind == ReviewKind.SECOND_OPINION) {
            val fd = extract(masked.value, "DRAFT FINDING:")?.jsonObject
            buildJsonObject {
                put("kind", "SECOND_OPINION"); put("summary", "Mock review: no model was called."); put("greenTagAllowed", JsonNull)
                put("items", buildJsonArray { add(buildJsonObject {
                    put("findingId", fd?.get("id")?.jsonPrimitive?.content ?: "unknown"); put("action", "CONFIRM"); put("proposedClass", JsonNull); put("proposedRule", JsonNull)
                    put("repeatOf", JsonNull); put("duplicateOf", JsonNull); put("cite", fd?.get("rule") ?: JsonNull); put("reason", "MOCK: rule-based check only.")
                }) })
            }
        } else {
            val report = extract(masked.value, "REPORT (masked):") as? JsonArray ?: JsonArray(emptyList())
            val history = extract(masked.value, "HISTORY (prior inspections):") as? JsonArray ?: JsonArray(emptyList())
            val open = history.map { it.jsonObject }.filter { it["status"]?.jsonPrimitive?.contentOrNull != "corrected" }
            buildJsonObject {
                put("kind", "CLOSE_CHECK"); put("summary", "Mock close check: repeats matched by rule ID only."); put("greenTagAllowed", open.isEmpty())
                put("items", buildJsonArray {
                    for (r in report.map { it.jsonObject }) {
                        val h = open.firstOrNull { it["rule"] == r["rule"] } ?: continue
                        add(buildJsonObject {
                            put("findingId", r["id"] ?: JsonNull); put("action", "FLAG_REPEAT"); put("proposedClass", JsonNull); put("proposedRule", JsonNull)
                            put("repeatOf", h["id"] ?: JsonNull); put("duplicateOf", JsonNull); put("cite", "69A-46.041(4)(a)")
                            put("reason", "MOCK: same rule ${r["rule"]?.jsonPrimitive?.content} open from prior inspection ${h["date"]?.jsonPrimitive?.content ?: ""}".trim())
                        })
                    }
                })
            }
        }
        return InferenceResult(out.toString(), "MOCK", "mock-rules-v1", 0, 0, "MOCK")
    }

    private fun extract(text: String, marker: String): JsonElement? {
        val i = text.indexOf(marker); if (i < 0) return null
        val rest = text.substring(i + marker.length)
        val a = rest.indexOfFirst { it == '[' || it == '{' }; if (a < 0) return null
        val open = rest[a]; val close = if (open == '[') ']' else '}'
        var depth = 0
        for (j in a until rest.length) {
            if (rest[j] == open) depth++ else if (rest[j] == close && --depth == 0) return try { Json.parseToJsonElement(rest.substring(a, j + 1)) } catch (e: Exception) { null }
        }
        return null
    }
}
