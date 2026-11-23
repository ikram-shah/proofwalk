package dev.elementcall.core

import kotlinx.serialization.json.*

data class DefectHit(val id: String, val hits: Int, val first: Int)
data class Floor(val cs: Int, val why: String) { fun json() = obj("cs" to jn(cs), "why" to js(why)) }
data class ModelCall(val d: String, val cs: Int, val q: Double?, val m: List<Int>) { fun json() = obj("d" to js(d), "cs" to jn(cs), "q" to jd(q), "m" to arr(m.map { jn(it) })) }
data class ChecklistItem(val id: Int, val key: String, val label: String, val present: Boolean, val reason: String) {
    fun json() = obj("id" to jn(id), "key" to js(key), "label" to js(label), "present" to jb(present), "reason" to js(reason)) }
data class Change(val status: String, val fromCs: Int?, val year: Int?, val text: String) { fun json() = obj("status" to js(status), "fromCs" to jn(fromCs), "year" to jn(year), "text" to js(text)) }
data class ConfidenceResult(val checks: List<Pair<String, Boolean>>, val failed: Int, val label: String) {
    fun json() = obj("checks" to JsonObject(linkedMapOf(*checks.map { it.first to jb(it.second) }.toTypedArray())), "failed" to jn(failed), "label" to js(label)) }

data class CallResult(
    val defect: String?, val defectName: String?, val cs: Int?, val csLabel: String?, val q: Double?, val qSource: String?, val unit: String,
    val modelCs: Int?, val measured: Floor?, val cue: Floor?, val raised: Boolean, val reasons: List<String>, val location: String?, val measurements: List<Measurement>,
    val checklist: List<ChecklistItem>, val primary: Int?, val change: Change, val critical: Boolean, val confidence: ConfidenceResult,
) {
    fun json() = obj("defect" to js(defect), "defectName" to js(defectName), "cs" to jn(cs), "csLabel" to js(csLabel), "q" to jd(q), "qSource" to js(qSource), "unit" to js(unit),
        "modelCs" to jn(modelCs), "measured" to (measured?.json() ?: JsonNull), "cue" to (cue?.json() ?: JsonNull), "raised" to jb(raised), "reasons" to arr(reasons.map { js(it) }),
        "location" to js(location), "measurements" to arr(measurements.map { it.json() }), "checklist" to arr(checklist.map { it.json() }), "primary" to jn(primary),
        "change" to change.json(), "critical" to jb(critical), "confidence" to confidence.json())
}

/** The element call engine: evidence, thresholds, guard, checklist, change flag and confidence, all in code. */
class Caller(val spec: Spec) {
    val parser = EvidenceParser(spec); val cards = Cards(spec); val text get() = parser.text
    private val hedges = spec.confidence["hedges"]!!.jsonObject
    private val hedgeChars = hedges.strList("chars"); private val hedgeWords = hedges.strList("words"); private val hedgePrefixes = hedges.strList("prefixes")
    private val defaultCs = spec.mock.int("defaultCs")

    fun matchDefects(p: RulePack, ids: List<String>, tokens: List<String>): List<DefectHit> {
        data class H(val h: DefectHit, val order: Int)
        val out = ArrayList<H>()
        ids.forEachIndexed { order, id -> val d = p.defect(id) ?: return@forEachIndexed; val ms = text.findPositive(tokens, d.keywords); if (ms.isNotEmpty()) out.add(H(DefectHit(id, ms.size, ms[0].start), order)) }
        return out.sortedWith(compareByDescending<H> { it.h.hits }.thenBy { it.h.first }.thenBy { it.order }).map { it.h }
    }
    fun measuredCs(p: RulePack, d: Defect, ms: List<Measurement>): Floor? {
        var best: Floor? = null
        for (m in d.measure) {
            val v = EvidenceParser.maxOf(ms, m.kind) ?: continue
            var cs = m.bands.last().cs
            for (b in m.bands) {
                if (b.below != null && v < b.below) { cs = b.cs; break }
                if (b.atMost != null && v <= b.atMost) { cs = b.cs; break }
            }
            val u = UNITS[m.kind] ?: ""
            if (best == null || cs > best.cs) best = Floor(cs, "${m.kind} ${fmt(v)}${if (u == "%") "%" else " $u"} → ${p.levelName(cs)}")
        }
        return best
    }
    fun cueCs(p: RulePack, d: Defect?, tokens: List<String>): Floor? {
        var best: Floor? = null
        for (c in (d?.cues ?: emptyList()) + p.cues) if (text.findPositive(tokens, listOf(c.phrase)).isNotEmpty() && (best == null || c.cs > best.cs)) best = Floor(c.cs, "\"${c.phrase}\" → ${p.levelName(c.cs)}")
        return best
    }
    fun hasHedge(note: String): Boolean {
        val low = text.preNormalize(note)
        if (hedgeChars.any { low.contains(it) }) return true
        val toks = Text.rawTokens(low)
        if (Text.findPhrases(toks, hedgeWords).isNotEmpty()) return true
        return toks.any { t -> hedgePrefixes.any { t.startsWith(it) } }
    }
    fun confidence(schemaValid: Boolean, defectOnCard: Boolean, evidenceComplete: Boolean, note: String, thresholdAgrees: Boolean, cs: Int?, critical: Boolean): ConfidenceResult {
        val checks = listOf("schemaValid" to schemaValid, "defectOnCard" to defectOnCard, "evidenceComplete" to evidenceComplete, "noHedge" to !hasHedge(note), "thresholdAgrees" to thresholdAgrees)
        val failed = checks.count { !it.second }
        val label = when { !schemaValid || failed >= 2 -> "NEEDS_CALL"; failed == 1 || (cs ?: 0) >= 3 || critical -> "CHECK"; else -> "READY" }
        return ConfidenceResult(checks, failed, label)
    }

    /** Final CS = max(model CS, measured CS, cue floor): the model can raise a call, never lower it. */
    fun call(card: Card, note: String, model: ModelCall?, attachments: List<String> = emptyList()): CallResult {
        val p = spec.pack(card.pack); val ev = parser.parse(note)
        val cardIds = card.defects.map { it.id }
        val modelDefect = model?.d?.takeIf { it in cardIds }
        val code = matchDefects(p, cardIds, ev.tokens).firstOrNull()?.id
        val d = (modelDefect ?: code)?.let { p.defect(it) }
        val measured = d?.let { measuredCs(p, it, ev.measurements) }
        val cue = cueCs(p, d, ev.tokens)
        val fl = maxOf(measured?.cs ?: 0, cue?.cs ?: 0); val floor = if (fl == 0) null else fl
        // "No defects" on an element with no defect named: CS1, all of the element's quantity.
        val clearHits = if (d == null && cue == null && (model == null || model.cs == 1)) text.findPositive(ev.tokens, p.clearPhrases) else emptyList()
        val clear = clearHits.isNotEmpty()
        val cs: Int? = when { clear -> 1; d == null -> cue?.cs; model != null -> maxOf(model.cs, floor ?: 0); else -> floor ?: defaultCs }
        val raised = model != null && cs != null && cs > model.cs
        val reasons = ArrayList<String>()
        if (model != null) reasons.add("model → ${p.levelName(model.cs)}")
        measured?.let { reasons.add(it.why) }; cue?.let { reasons.add(it.why) }
        if (clear) reasons.add("\"${clearHits[0].phrase}\" → ${p.levelName(1)} (whole element)")
        if (model == null && d != null && floor == null) reasons.add("no measurement or severity word → default ${p.levelName(cs!!)}")

        val unit = card.element.unit
        val qm = ev.measurements.firstOrNull { it.kind == QTY_KIND[unit] }
        val pct = if (d != null && d.measure.none { it.kind == "pct" }) ev.measurements.firstOrNull { it.kind == "pct" } else null
        var q: Double? = null; var qSource: String? = null
        if (qm != null) { q = qm.value; qSource = "note" }
        else if (pct != null && card.element.totalQty > 0) { q = round4(card.element.totalQty * pct.value / 100); qSource = "note" }
        else if (model?.q != null) { q = model.q; qSource = "model" }
        else if (clear) { q = card.element.totalQty; qSource = "card" }

        val reasonOf = LinkedHashMap<Int, String>()
        fun add(ids: List<Int>, r: String) { for (id in ids) if (id !in reasonOf) reasonOf[id] = r }
        if (clear) { /* nothing to prove for a clear element */ }
        else if (d == null || cs == null) add(p.always, "always")
        else {
            add(if (cs >= 2) p.always else listOf(p.always[0]), "always")
            add(d.evidence[cs.toString()] ?: emptyList(), "cs")
            if (card.last != null && cs > card.last.cs) add(p.changeEvidence, "change")
        }
        if (model != null) add(model.m.filter { id -> p.evidence.any { it.id == id } }, "model")
        val checklist = p.evidence.filter { it.id in reasonOf }.map { e -> ChecklistItem(e.id, e.key, e.label, parser.detect(e.detect, ev, d != null, attachments), reasonOf[e.id]!!) }
        fun missing(id: Int) = checklist.any { it.id == id && !it.present }
        val primary = if (d == null && missing(p.always[0])) p.always[0] else p.priority.firstOrNull { missing(it) }

        val last = card.last
        val change = when {
            last == null -> Change("NEW", null, null, "No call on record from last cycle.")
            cs == null || cs == last.cs -> Change("SAME", last.cs, last.year, "Same as ${last.year} (${p.levelName(last.cs)}).")
            else -> Change(if (cs > last.cs) "UP" else "DOWN", last.cs, last.year, "Changed since ${last.year}: was ${p.levelName(last.cs)}.")
        }
        val critical = cs == 4 || text.findPositive(ev.tokens, p.criticalCues).isNotEmpty() || (card.element.fractureCritical && (cs ?: 0) >= 3)
        val thresholdAgrees = model != null && !raised && (measured == null || model.cs == measured.cs)
        val conf = confidence(model != null, modelDefect != null || (clear && model?.d == "0"), checklist.all { it.present }, note, thresholdAgrees, cs, critical)
        return CallResult(d?.id, d?.name, cs, cs?.let { p.levelName(it) }, q, qSource, unit, model?.cs, measured, cue, raised, reasons, ev.location, ev.measurements, checklist, primary, change, critical, conf)
    }
    companion object { val QTY_KIND = mapOf("sf" to "area", "ft" to "length", "each" to "count") }
}
