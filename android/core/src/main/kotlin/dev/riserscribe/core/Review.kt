package dev.riserscribe.core

import kotlinx.serialization.json.*

data class ReviewFinding(val id: String, val comp: String, val loc: String, val cls: String, val rule: String, val text: String, val note: String, val rev: Int, val guardState: String)
data class HistoryItem(val id: String, val inspectionDate: String, val rule: String, val cls: String, val component: String, val location: String, val text: String, val status: String)
data class ReviewItem(val findingId: String, val action: String, val proposedClass: String?, val proposedRule: String?, val repeatOf: String?, val duplicateOf: String?, val cite: String?, val reason: String)
data class ReviewDoc(val kind: String, val summary: String, val greenTagAllowed: Boolean?, val items: List<ReviewItem>)
data class Proposal(val findingId: String, val type: String, val from: String?, val to: String?, val escalation: Boolean, val adviceOnly: Boolean, val stale: Boolean, val cite: String?, val reason: String, val label: String)
data class Escalation(val from: String, val to: String, val at: String, val by: String)
data class FindingState(val cls: String, val rule: String, val rev: Int, val foundAt: String, val repeatOf: String?, val escalations: List<Escalation>, val deadlines: Deadlines)
data class AcceptResult(val ok: Boolean, val state: FindingState, val reason: String? = null)
data class FindingRef(val rev: Int, val cls: String, val rule: String)

/** Cloud review: masked payloads, proposals with staleness, accept flow that never lowers or resets (sections 7.7, 9.2). */
class Review(private val spec: Spec) {
    private val mask = Mask(spec)
    private val dl = DeadlineCalc(spec)
    private val actions = listOf("CONFIRM", "CHANGE_CLASS", "CHANGE_RULE", "FLAG_REPEAT", "FLAG_DUPLICATE", "ADD_NOTE")

    fun rulePackText() = spec.rules.joinToString("\n") { "${it.id}|${it.cls}|${it.component}|${it.summary}|cite: ${it.cite}" }
    fun deadlineText(j: String = "FL"): String {
        val t = spec.deadlines[j]!!.jsonObject
        val g = spec.deadlines["greenTagRule"]!!.jsonObject
        fun s(o: JsonObject, k: String) = (o[k] as? JsonPrimitive)?.contentOrNull ?: "none"
        return listOf("impairment", "critical", "noncritical", "observation").joinToString("\n") { c -> val r = t[c]!!.jsonObject; "$c: tag ${r.s("tag")}; owner ${s(r, "ownerText")}; AHJ ${s(r, "ahjText")}" } + "\n${g.s("text")} (${g.s("cite")})."
    }
    private val slot = Regex("\\{\\{([A-Z_]+)\\}\\}")
    private fun fill(tpl: String, slots: Map<String, String>) = slot.replace(tpl) { slots[it.groupValues[1]] ?: "" }
    private fun maskedJson(e: JsonElement) = mask.run(e.toString()).text.value

    fun secondOpinionPayload(f: ReviewFinding, context: String, company: List<CompanyRule>, j: String = "FL"): MaskedText = MaskedText.trusted(fill(spec.secondOpinionTemplate, mapOf(
        "JURISDICTION" to j, "RULEPACK_FULL" to rulePackText(), "DEADLINES" to deadlineText(j),
        "COMPANY_RULES" to if (company.isEmpty()) "none" else mask.run(company.joinToString("\n") { "- \"${it.pattern}\" -> ${it.ruleId} (${it.correctedClass}): ${it.reason}" }).text.value,
        "CONTEXT" to context, "NOTE" to mask.run(f.note).text.value,
        "FINDING" to maskedJson(buildJsonObject { put("id", f.id); put("comp", f.comp); put("loc", f.loc); put("cls", f.cls); put("rule", f.rule); put("text", f.text) }),
    )))

    fun closeCheckPayload(findings: List<ReviewFinding>, history: List<HistoryItem>, context: String, company: List<CompanyRule>, j: String = "FL"): MaskedText = MaskedText.trusted(fill(spec.closeCheckTemplate, mapOf(
        "JURISDICTION" to j, "RULEPACK_FULL" to rulePackText(), "DEADLINES" to deadlineText(j),
        "COMPANY_RULES" to if (company.isEmpty()) "none" else mask.run(company.joinToString("\n") { "- \"${it.pattern}\" -> ${it.ruleId} (${it.correctedClass})" }).text.value,
        "CONTEXT" to context,
        "HISTORY" to maskedJson(JsonArray(history.map { h -> buildJsonObject { put("id", h.id); put("date", h.inspectionDate); put("rule", h.rule); put("class", h.cls); put("component", h.component); put("location", h.location); put("text", h.text); put("status", h.status) } })),
        "REPORT" to maskedJson(JsonArray(findings.map { f -> buildJsonObject { put("id", f.id); put("comp", f.comp); put("loc", f.loc); put("cls", f.cls); put("rule", f.rule); put("text", f.text) } })),
    )))

    data class ParsedReview(val ok: Boolean, val doc: ReviewDoc?, val errors: List<String>)
    fun parse(raw: String): ParsedReview {
        val a = raw.indexOf('{'); val b = raw.lastIndexOf('}')
        if (a < 0 || b < a) return ParsedReview(false, null, listOf("no JSON object"))
        val o = try { Json.parseToJsonElement(raw.substring(a, b + 1)) as? JsonObject } catch (e: Exception) { return ParsedReview(false, null, listOf("invalid JSON")) }
        val kind = (o?.get("kind") as? JsonPrimitive)?.contentOrNull
        if (o == null || (kind != "SECOND_OPINION" && kind != "CLOSE_CHECK")) return ParsedReview(false, null, listOf("bad kind"))
        val errors = ArrayList<String>(); val items = ArrayList<ReviewItem>()
        (o["items"] as? JsonArray ?: JsonArray(emptyList())).forEachIndexed { i, x ->
            val it = x as? JsonObject
            fun s(k: String) = (it?.get(k) as? JsonPrimitive)?.takeIf { p -> p.isString }?.content
            if (it == null || s("findingId") == null || s("action") !in actions) { errors.add("items[$i]: invalid"); return@forEachIndexed }
            val pc = s("proposedClass")
            if (it["proposedClass"] != null && it["proposedClass"] !is JsonNull && pc !in spec.enum("cls")) { errors.add("items[$i]: bad class"); return@forEachIndexed }
            items.add(ReviewItem(s("findingId")!!, s("action")!!, pc, s("proposedRule"), s("repeatOf"), s("duplicateOf"), s("cite"), (it["reason"] as? JsonPrimitive)?.contentOrNull ?: ""))
        }
        val green = (o["greenTagAllowed"] as? JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull
        return ParsedReview(errors.isEmpty(), ReviewDoc(kind, (o["summary"] as? JsonPrimitive)?.contentOrNull ?: "", green, items), errors)
    }

    fun proposals(doc: ReviewDoc, findings: Map<String, FindingRef>, baseRevs: Map<String, Int>): List<Proposal> {
        val out = ArrayList<Proposal>()
        for (it in doc.items) {
            val f = findings[it.findingId] ?: continue
            val stale = baseRevs[it.findingId]?.let { b -> b != f.rev } ?: false
            fun p(type: String, from: String?, to: String?, esc: Boolean, advice: Boolean, label: String) = Proposal(it.findingId, type, from, to, esc, advice, stale, it.cite, it.reason, label)
            when {
                it.action == "CHANGE_CLASS" && it.proposedClass != null && it.proposedClass != f.cls -> {
                    val up = SEVERITY[it.proposedClass]!! > SEVERITY[f.cls]!!
                    out.add(p("CLASS", f.cls, it.proposedClass, up, !up, if (up) "Escalated by cloud review" else "Cloud suggests a lower class (advice only)"))
                }
                it.action == "CHANGE_RULE" && it.proposedRule != null && spec.rule(it.proposedRule) != null && it.proposedRule != f.rule -> {
                    val r = spec.rule(it.proposedRule)!!
                    val up = SEVERITY[r.cls]!! >= SEVERITY[f.cls]!!
                    out.add(p("RULE", f.rule, r.id, SEVERITY[r.cls]!! > SEVERITY[f.cls]!!, !up, if (up) "Rule line suggested by cloud review" else "Cloud suggests a lower-class rule (advice only)"))
                }
                it.action == "FLAG_REPEAT" && it.repeatOf != null -> out.add(p("REPEAT", null, it.repeatOf, false, false, "Repeat from prior inspection"))
                it.action == "FLAG_DUPLICATE" && it.duplicateOf != null -> out.add(p("DUPLICATE", null, it.duplicateOf, false, true, "Possible duplicate"))
                it.action == "ADD_NOTE" && it.reason.isNotEmpty() -> out.add(p("NOTE", null, null, false, true, "Cloud review note"))
            }
        }
        return out
    }

    fun accept(s: FindingState, p: Proposal, now: String, j: String = "FL"): AcceptResult {
        if (p.stale) return AcceptResult(false, s, "stale: the finding changed after this review was requested")
        if (p.adviceOnly) return AcceptResult(false, s, "advice only: cloud review cannot lower a class")
        if (p.type == "CLASS" && p.to != null) {
            if (SEVERITY[p.to]!! <= SEVERITY[s.cls]!!) return AcceptResult(false, s, "not an escalation")
            return AcceptResult(true, s.copy(cls = p.to, rev = s.rev + 1, deadlines = dl.escalate(s.deadlines, p.to, j, s.foundAt), escalations = s.escalations + Escalation(s.cls, p.to, now, "cloud review")))
        }
        if (p.type == "RULE" && p.to != null) {
            val r = spec.rule(p.to)!!
            val cls = if (SEVERITY[r.cls]!! > SEVERITY[s.cls]!!) r.cls else s.cls
            val changed = cls != s.cls
            return AcceptResult(true, s.copy(rule = r.id, cls = cls, rev = s.rev + 1, deadlines = if (changed) dl.escalate(s.deadlines, cls, j, s.foundAt) else s.deadlines,
                escalations = if (changed) s.escalations + Escalation(s.cls, cls, now, "cloud review") else s.escalations))
        }
        if (p.type == "REPEAT" && p.to != null) return AcceptResult(true, s.copy(repeatOf = p.to, rev = s.rev + 1))
        return AcceptResult(false, s, "nothing to apply")
    }

    /** GREEN tag decided by code: never while a prior deficiency or impairment is still open (69A-46.041(4)(a)). */
    fun greenTagAllowed(history: List<HistoryItem>, current: List<String>): Boolean =
        history.none { it.status != "corrected" && it.cls != "observation" } && current.none { it != "observation" }
}
