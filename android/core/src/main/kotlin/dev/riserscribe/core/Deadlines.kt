package dev.riserscribe.core

import kotlinx.serialization.json.*
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

data class Notice(val dueAt: String, val text: String, val status: String? = null)
data class Deadlines(val supported: Boolean, val cls: String, val tag: String, val owner: Notice?, val ahj: Notice?, val cite: String?)

/** Owner and AHJ deadlines from code, never from a model (section 7.8). */
class DeadlineCalc(private val spec: Spec) {
    private val fmt = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC)
    private fun iso(ms: Long) = fmt.format(Instant.ofEpochMilli(ms))
    private fun parse(s: String) = Instant.parse(s).toEpochMilli()
    private val H = 3_600_000L

    fun compute(cls: String, jurisdiction: String, foundAt: String, correctedAt: String? = null): Deadlines {
        val tag = spec.deadlines["defaultTags"]!!.jsonObject.s(cls)
        val table = spec.deadlines[jurisdiction]?.takeIf { jurisdiction in spec.jurisdictions }?.jsonObject
            ?: return Deadlines(false, cls, tag, null, null, null)
        val row = table[cls]!!.jsonObject
        val t0 = parse(foundAt)
        fun intOrNull(k: String) = row[k]?.takeIf { it !is JsonNull }?.jsonPrimitive?.long
        fun strOrNull(k: String) = row[k]?.takeIf { it !is JsonNull }?.jsonPrimitive?.content
        val owner = intOrNull("ownerHours")?.let { Notice(iso(t0 + it * H), strOrNull("ownerText") ?: "") }
        val ahj = intOrNull("ahjHours")?.let {
            val due = t0 + it * H
            val fixed = correctedAt != null && parse(correctedAt) <= due
            Notice(iso(due), strOrNull("ahjText") ?: "", if (fixed) "NOT_REQUIRED" else "REQUIRED_IF_UNCORRECTED")
        }
        return Deadlines(true, cls, row.s("tag"), owner, ahj, strOrNull("cite"))
    }

    private fun earlier(a: Notice?, b: Notice?): Notice? = when { a == null -> b; b == null -> a; parse(a.dueAt) <= parse(b.dueAt) -> a; else -> b }

    /** Escalation adds deadlines but never resets or extends a clock (D11). */
    fun escalate(existing: Deadlines, newClass: String, jurisdiction: String, foundAt: String, correctedAt: String? = null): Deadlines {
        if (SEVERITY[newClass]!! <= SEVERITY[existing.cls]!!) return existing
        val next = compute(newClass, jurisdiction, foundAt, correctedAt)
        return next.copy(owner = earlier(existing.owner, next.owner), ahj = earlier(existing.ahj, next.ahj))
    }

    fun countdown(dueAt: String, now: String): String {
        var s = maxOf(0L, (parse(dueAt) - parse(now)) / 1000)
        val h = s / 3600; s -= h * 3600; val m = s / 60; s -= m * 60
        return "%02d:%02d:%02d".format(h, m, s)
    }
}
