package dev.riserscribe.core

import kotlinx.serialization.json.*

data class Finding(val comp: String, val loc: String, val cls: String, val rule: String, val text: String, val ask: String?)
data class ParseResult(val ok: Boolean, val findings: List<Finding>, val errors: List<String>, val raw: String)

/** Tolerant JSON parse + strict validation of the compact schema. No retry on failure. */
class Parser(private val spec: Spec) {
    private val comps = spec.enum("comp"); private val classes = spec.enum("cls")
    private val fence = Regex("```(?:json)?", RegexOption.IGNORE_CASE)

    fun parse(raw: String): ParseResult {
        val errors = ArrayList<String>()
        var s = fence.replace(raw, "")
        val a = s.indexOf('{'); val b = s.lastIndexOf('}')
        if (a < 0 || b < a) return ParseResult(false, emptyList(), listOf("no JSON object"), raw)
        s = s.substring(a, b + 1)
        val obj = try { Json.parseToJsonElement(s) } catch (e: Exception) { return ParseResult(false, emptyList(), listOf("invalid JSON"), raw) }
        val arr = (obj as? JsonObject)?.get("f") as? JsonArray ?: return ParseResult(false, emptyList(), listOf("missing f array"), raw)
        val out = ArrayList<Finding>()
        arr.forEachIndexed { i, x ->
            val o = when (x) { is JsonObject -> x; is JsonArray -> JsonObject(emptyMap()); else -> { errors.add("f[$i]: not an object"); return@forEachIndexed } }
            fun str(k: String): String? = (o[k] as? JsonPrimitive)?.takeIf { it.isString }?.content
            fun present(k: String) = o[k] != null && o[k] !is JsonNull
            val e = ArrayList<String>()
            if (str("comp") !in comps) e.add("comp")
            if (str("cls") !in classes) e.add("cls")
            if (str("rule") == null) e.add("rule")
            if (str("text")?.trim().isNullOrEmpty()) e.add("text")
            if (present("loc") && str("loc") == null) e.add("loc")
            if (present("ask") && str("ask") == null) e.add("ask")
            if (e.isNotEmpty()) { errors.add("f[$i]: bad ${e.joinToString(",")}"); return@forEachIndexed }
            val ask = str("ask")?.trim()?.takeIf { it.isNotEmpty() }
            out.add(Finding(str("comp")!!, (str("loc") ?: "").trim(), str("cls")!!, str("rule")!!.trim(), str("text")!!.trim(), ask))
        }
        val max = spec.maxFindings
        val f = if (out.size > max) { errors.add("more than $max findings; extra dropped"); out.take(max) } else out
        return ParseResult(errors.isEmpty(), f, errors, raw)
    }
}
