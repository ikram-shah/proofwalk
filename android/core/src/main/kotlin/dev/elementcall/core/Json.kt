package dev.elementcall.core

import kotlinx.serialization.json.*

/** Ordered JSON builders and a serializer that matches TypeScript JSON.stringify byte for byte. */
fun obj(vararg pairs: Pair<String, JsonElement>): JsonObject = JsonObject(linkedMapOf(*pairs))
fun arr(items: List<JsonElement>): JsonArray = JsonArray(items)
fun js(v: String?): JsonElement = if (v == null) JsonNull else JsonPrimitive(v)
fun jn(v: Int?): JsonElement = if (v == null) JsonNull else JsonPrimitive(v)
fun jd(v: Double?): JsonElement = if (v == null) JsonNull else JsonPrimitive(v)
fun jb(v: Boolean): JsonElement = JsonPrimitive(v)

fun stringify(e: JsonElement): String = when (e) {
    is JsonNull -> "null"
    is JsonObject -> e.entries.joinToString(",", "{", "}") { quote(it.key) + ":" + stringify(it.value) }
    is JsonArray -> e.joinToString(",", "[", "]") { stringify(it) }
    is JsonPrimitive -> when {
        e.isString -> quote(e.content)
        e.booleanOrNull != null -> e.content
        else -> numText(e.content.toDouble())
    }
}
fun numText(d: Double): String = if (d == Math.rint(d) && Math.abs(d) < 1e15) d.toLong().toString() else d.toString()
fun quote(s: String): String {
    val sb = StringBuilder("\"")
    for (ch in s) when {
        ch == '"' -> sb.append("\\\""); ch == '\\' -> sb.append("\\\\"); ch == '\n' -> sb.append("\\n"); ch == '\r' -> sb.append("\\r"); ch == '\t' -> sb.append("\\t")
        ch == '\b' -> sb.append("\\b"); ch == '\u000C' -> sb.append("\\f"); ch.code < 0x20 -> sb.append(String.format("\\u%04x", ch.code)); else -> sb.append(ch)
    }
    return sb.append('"').toString()
}

/** Deep equality with numbers compared by value (40 == 40.0) and objects by key set. */
fun jsonEq(a: JsonElement, b: JsonElement): Boolean = when {
    a is JsonNull || b is JsonNull -> a is JsonNull && b is JsonNull
    a is JsonObject && b is JsonObject -> a.keys == b.keys && a.keys.all { jsonEq(a[it]!!, b[it]!!) }
    a is JsonArray && b is JsonArray -> a.size == b.size && a.indices.all { jsonEq(a[it], b[it]) }
    a is JsonPrimitive && b is JsonPrimitive -> when {
        a.isString || b.isString -> a.isString == b.isString && a.content == b.content
        a.booleanOrNull != null || b.booleanOrNull != null -> a.content == b.content
        else -> a.content.toDouble() == b.content.toDouble()
    }
    else -> false
}

internal fun JsonObject.s(k: String): String = this[k]!!.jsonPrimitive.content
internal fun JsonObject.sOrNull(k: String): String? = (this[k] as? JsonPrimitive)?.takeIf { it.isString }?.content
internal fun JsonObject.num(k: String): Double = this[k]!!.jsonPrimitive.double
internal fun JsonObject.numOrNull(k: String): Double? = (this[k] as? JsonPrimitive)?.takeIf { !it.isString && it.booleanOrNull == null }?.doubleOrNull
internal fun JsonObject.int(k: String): Int = this[k]!!.jsonPrimitive.double.toInt()
internal fun JsonObject.bool(k: String): Boolean = this[k]!!.jsonPrimitive.boolean
internal fun JsonElement.strings(): List<String> = jsonArray.map { it.jsonPrimitive.content }
internal fun JsonObject.strList(k: String): List<String> = this[k]!!.strings()
/** Integer value of a JSON number (2 and 2.0), else null. */
internal fun intOf(e: JsonElement?): Int? { val p = e as? JsonPrimitive ?: return null; if (p.isString || p.booleanOrNull != null) return null; val d = p.doubleOrNull ?: return null; return if (d.isFinite() && d == Math.rint(d) && Math.abs(d) < 1e15) d.toInt() else null }
internal fun present(e: JsonElement?): Boolean = e != null && e !is JsonNull
