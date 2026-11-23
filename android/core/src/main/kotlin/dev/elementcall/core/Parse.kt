package dev.elementcall.core

import kotlinx.serialization.json.*

data class CallParse(val ok: Boolean, val call: ModelCall?, val errors: List<String>) { fun json() = obj("ok" to jb(ok), "call" to (call?.json() ?: JsonNull), "errors" to arr(errors.map { js(it) })) }

private val FENCE = Regex("```(?:json)?", RegexOption.IGNORE_CASE)
private val DEFECT_ID = Regex("^[A-Z0-9]{1,6}$")

/** Strip code fences, take the outermost {...}, parse. Null on failure. */
fun jsonObject(raw: String): JsonObject? {
    val s = raw.replace(FENCE, "")
    val a = s.indexOf('{'); val b = s.lastIndexOf('}')
    if (a < 0 || b < a) return null
    return try { Json.parseToJsonElement(s.substring(a, b + 1)) as? JsonObject } catch (e: Exception) { null }
}

/** Tolerant parse + strict validation of {"d","cs","q","m"}. No retry on failure. */
fun parseCall(raw: String): CallParse {
    val o = jsonObject(raw) ?: return CallParse(false, null, listOf("no JSON object"))
    val errors = ArrayList<String>()
    val dp = o["d"] as? JsonPrimitive
    var d: String? = when { dp != null && dp.isString -> dp.content.trim().uppercase(); else -> intOf(o["d"])?.toString() }
    if (d != null && !DEFECT_ID.matches(d)) d = null
    if (d == null) errors.add("d")
    val cs = intOf(o["cs"])?.takeIf { it in 1..4 }
    if (cs == null) errors.add("cs")
    val qp = o["q"] as? JsonPrimitive
    var q: Double? = null
    val qn = if (qp != null && !qp.isString && qp.booleanOrNull == null) qp.doubleOrNull else null
    if (qn != null && qn.isFinite() && qn >= 0) q = qn else if (present(o["q"])) errors.add("q")
    val m = ArrayList<Int>()
    val ma = o["m"]
    if (ma is JsonArray) { for (x in ma) { val i = intOf(x); if (i != null && i in 1..99) { if (i !in m) m.add(i) } else errors.add("m item") } }
    else if (present(ma)) errors.add("m")
    if (d == null || cs == null) return CallParse(false, null, errors)
    return CallParse(errors.isEmpty(), ModelCall(d, cs, q, m), errors)
}
