package dev.elementcall.core

import kotlinx.serialization.json.*

data class FieldCall(val pack: String, val elementId: String, val defect: String?, val cs: Int?, val q: Double?, val unit: String, val location: String?, val photo: Boolean, val source: String) {
    companion object { fun from(o: JsonObject) = FieldCall(o.s("pack"), o.s("elementId"), o.sOrNull("defect"), intOf(o["cs"]), o.numOrNull("q"), o.s("unit"), o.sOrNull("location"), o.bool("photo"), o.s("source")) }
}
data class BridgeSummary(val structureId: String, val name: String, val elements: List<Pair<String, Double>>, val record: Map<String, String?>)
data class RecheckDoc(val v: String, val d: String?, val cs: Int?, val q: Double?, val reason: String, val used: List<String>) {
    fun json() = obj("v" to js(v), "d" to js(d), "cs" to jn(cs), "q" to jd(q), "reason" to js(reason), "used" to arr(used.map { js(it) })) }
data class RecheckParse(val ok: Boolean, val doc: RecheckDoc?, val errors: List<String>)
data class RecordIssue(val kind: String, val elementId: String?, val item: String?, val text: String) { fun json() = obj("kind" to js(kind), "elementId" to js(elementId), "item" to js(item), "text" to js(text)) }
data class RecordParse(val ok: Boolean, val issues: List<RecordIssue>, val narrative: String, val errors: List<String>)

/** Cloud request builders (ONLY_IN_CLOUD) and parsers: card compile, re-check, record check. */
class Cloud(private val spec: Spec) {
    private val mask = Mask(spec); private val cards = Cards(spec)
    private fun fill(tpl: String, slots: Map<String, String>) = SLOT.replace(tpl) { slots[it.groupValues[1]] ?: "" }

    /** Full pack text for one element. App-generated, no user data. */
    fun manualText(packName: String, elementId: String): String {
        val p = spec.packs[packName] ?: return ""; val el = p.element(elementId) ?: return ""
        val l = arrayListOf("${el.id} ${el.name} (unit ${el.unit}). Source: ${p.source}.")
        for (id in el.defects) { val d = p.defect(id)!!; l.add("DEFECT ${d.id} ${d.name} [${if (d.verified) "verified" else "not verified"}; ${d.cite}]"); for (k in 1..4) l.add(" ${p.levelName(k)}: ${d.cells[k.toString()] ?: ""}") }
        return l.joinToString("\n")
    }
    fun historyText(packName: String, h: List<LastCycle>): String {
        val p = spec.pack(packName)
        return mask.run(if (h.isEmpty()) "none" else h.joinToString("\n") { "${it.year}: ${p.levelName(it.cs)} ${fmt(it.qty)}, defect ${it.defect ?: "none"}. ${it.note}" }).text.value
    }
    private fun callJson(c: FieldCall) = obj("pack" to js(c.pack), "element" to js(c.elementId), "d" to js(c.defect), "cs" to jn(c.cs), "q" to jd(c.q), "unit" to js(c.unit), "location" to js(c.location), "photo" to jb(c.photo), "source" to js(c.source))

    /** Re-check request for one call. Every user-derived part passes the mask. */
    fun recheckPayload(packName: String, call: FieldCall, note: String, history: List<LastCycle>): MaskedText = MaskedText.trusted(fill(spec.recheckTemplate, mapOf(
        "CALL" to mask.run(stringify(callJson(call))).text.value, "NOTE" to mask.run(note).text.value, "MANUAL" to manualText(packName, call.elementId), "HISTORY" to historyText(packName, history))))
    fun recordPayload(packName: String, b: BridgeSummary, calls: List<Pair<FieldCall, String>>, history: List<LastCycle>): MaskedText {
        val p = spec.pack(packName)
        val bridge = obj("structureId" to js(b.structureId), "name" to js(b.name), "elements" to arr(b.elements.map { obj("id" to js(it.first), "totalQty" to jd(it.second)) }))
        val cs = arr(calls.map { (c, note) -> obj("element" to js(c.elementId), "d" to js(c.defect), "cs" to jn(c.cs), "q" to jd(c.q), "location" to js(c.location), "photo" to jb(c.photo), "note" to js(note)) })
        val rec = p.recordItems.joinToString("\n") { r -> val v = b.record[r.id] ?: ""; "${r.id} ${r.label}: ${if (v.isEmpty()) "BLANK" else v}" }
        return MaskedText.trusted(fill(spec.recordTemplate, mapOf("BRIDGE" to mask.run(stringify(bridge)).text.value, "CALLS" to mask.run(stringify(cs)).text.value, "RECORD" to rec.ifEmpty { "none" }, "HISTORY" to historyText(packName, history))))
    }
    fun compilePayload(card: Card, history: List<LastCycle>): MaskedText = MaskedText.trusted(fill(spec.compileTemplate, mapOf(
        "CARD_JSON" to mask.run(stringify(card.json())).text.value, "MANUAL" to manualText(card.pack, card.element.id),
        "OVERRIDES" to (if (card.overrides.isEmpty()) "none" else mask.run(card.overrides.joinToString("\n")).text.value), "HISTORY" to historyText(card.pack, history))))

    fun parseRecheck(raw: String): RecheckParse {
        val o = jsonObject(raw) ?: return RecheckParse(false, null, listOf("no JSON object"))
        val v = o.sOrNull("v")
        if (v == null || v !in spec.enum("verdict")) return RecheckParse(false, null, listOf("bad v"))
        val errors = ArrayList<String>()
        val d = o.sOrNull("d")?.trim()?.uppercase() ?: intOf(o["d"])?.toString()
        val cs = intOf(o["cs"])?.takeIf { it in 1..4 }
        if (present(o["cs"]) && cs == null) errors.add("cs")
        val q = o.numOrNull("q")?.takeIf { it.isFinite() }
        val allowed = spec.enum("used")
        val used = (o["used"] as? JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.takeIf { p -> p.isString }?.content }?.filter { it in allowed } ?: emptyList()
        return RecheckParse(errors.isEmpty(), RecheckDoc(v, d, cs, q, o.sOrNull("reason") ?: "", used), errors)
    }
    fun parseRecord(raw: String): RecordParse {
        val o = jsonObject(raw); val a = o?.get("issues") as? JsonArray ?: return RecordParse(false, emptyList(), "", listOf("no issues array"))
        val errors = ArrayList<String>(); val issues = ArrayList<RecordIssue>(); val kinds = spec.enum("recordIssue")
        a.forEachIndexed { i, x ->
            val xo = x as? JsonObject; val k = xo?.sOrNull("kind"); val t = xo?.sOrNull("text")
            if (xo == null || k == null || k !in kinds || t == null) errors.add("issues[$i]") else issues.add(RecordIssue(k, xo.sOrNull("elementId"), xo.sOrNull("item"), t))
        }
        return RecordParse(errors.isEmpty(), issues, o.sOrNull("narrative") ?: "", errors)
    }
    companion object {
        private val SLOT = Regex("\\{\\{([A-Z_]+)\\}\\}")
        fun outcome(defect: String?, cs: Int?, doc: RecheckDoc?): String = when {
            doc == null -> "PENDING"
            doc.v == "UNSURE" -> "UNSURE"
            doc.v == "AGREE" && (doc.cs == null || doc.cs == cs) && (doc.d == null || doc.d == defect) -> "AGREE"
            else -> "DISAGREE"
        }
    }
}
