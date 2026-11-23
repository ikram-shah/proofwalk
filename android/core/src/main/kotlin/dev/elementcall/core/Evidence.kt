package dev.elementcall.core

import kotlinx.serialization.json.*

data class Measurement(val kind: String, val value: Double) { fun json() = obj("kind" to js(kind), "value" to jd(value)) }
data class EvidenceParse(val measurements: List<Measurement>, val location: String?, val tokens: List<String>)

/** Deterministic parse that runs on every keystroke (evidence.json algorithm). */
class EvidenceParser(spec: Spec) {
    private data class M(val kind: String, val factor: Double, val res: List<Regex>)
    val text = Text(spec)
    private val measures = spec.evidence["measures"]!!.jsonArray.map { val o = it.jsonObject; M(o.s("kind"), o.num("factor"), o.strList("patterns").map { p -> Regex(p) }) }
    private val locations = spec.evidence.strList("locations").map { Regex(it) }

    fun parse(note: String): EvidenceParse {
        val norm = text.preNormalize(note)
        val t = StringBuilder(norm)
        val out = ArrayList<Measurement>()
        for (m in measures) for (re in m.res) {
            val hits = re.findAll(t.toString()).toList()
            for (h in hits) out.add(Measurement(m.kind, round4((h.groupValues[1].toDoubleOrNull() ?: 0.0) * m.factor)))
            for (h in hits) for (k in h.range) t.setCharAt(k, ' ')
        }
        val ts = t.toString()
        data class L(val start: Int, val len: Int, val text: String, val seq: Int)
        val locs = ArrayList<L>(); var seq = 0
        for (re in locations) for (h in re.findAll(ts)) locs.add(L(h.range.first, h.value.length, h.value.trim(), seq++))
        val sorted = locs.sortedWith(compareBy<L> { it.start }.thenByDescending { it.len }.thenBy { it.seq })
        val kept = ArrayList<String>(); var end = -1
        for (l in sorted) if (l.start >= end) { if (l.text !in kept) kept.add(l.text); end = l.start + l.len }
        return EvidenceParse(out, if (kept.isEmpty()) null else kept.joinToString(", "), Text.rawTokens(norm))
    }

    /** Is this checklist item present in the note (or attachments)? */
    fun detect(d: Detect, ev: EvidenceParse, defectFound: Boolean, attachments: List<String>): Boolean {
        var hit = false
        if (d.defect && defectFound) hit = true
        if (d.location && ev.location != null) hit = true
        if (d.measure != null && ev.measurements.any { it.kind in d.measure }) hit = true
        if (d.any != null && text.findPositive(ev.tokens, d.any).isNotEmpty()) hit = true
        if (d.attachment != null && d.attachment in attachments) hit = true
        if (hit && d.requireAny != null) hit = text.findPositive(ev.tokens, d.requireAny).isNotEmpty() || (d.requireAttachment != null && d.requireAttachment in attachments)
        return hit
    }
    companion object { fun maxOf(ms: List<Measurement>, kind: String): Double? = ms.filter { it.kind == kind }.maxOfOrNull { it.value } }
}
