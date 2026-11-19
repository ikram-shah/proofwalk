package dev.riserscribe.core

import kotlinx.serialization.json.*

data class DraftFinding(
    val comp: String, val loc: String, val finalClass: String, val rule: String, val text: String, val ask: String?,
    val modelClass: String?, val guardState: String, val guardRaised: Boolean, val guardSpan: GuardSpan?, val fromGuard: Boolean,
    val confidence: ConfidenceResult,
)
data class FollowUp(val findingIndex: Int, val kind: String, val question: String, val chips: List<String>)
data class GuardApplied(val finding: Finding, val span: GuardSpan?, val raised: Boolean, val injected: Boolean, val modelClass: String?)
data class CaptureResult(
    val note: String, val prompt: BuiltPrompt?, val inference: InferenceResult?, val schemaValid: Boolean, val parseErrors: List<String>, val rawText: String,
    val guard: GuardResult, val findings: List<DraftFinding>, val followUp: FollowUp?, val status: String, val error: String? = null,
)

enum class TechGuardAnswer(val chip: String) { STILL_CLOSED("Still closed"), RESTORED("Restored"), CLOSED_FOR_TEST("Closed for test") }

/** Capture loop (section 5.2): guard pre-pass, budgeted prompt, inference, parse, guard post-pass, confidence, follow-up. */
class Capture(private val spec: Spec) {
    val text = Text(spec)
    val guard = Guard(spec, text)
    val prompts = PromptBuilder(spec, text, guard)
    val parser = Parser(spec)
    val confidence = Confidence(spec)
    private val catToComp = spec.components["guardCategoryToComponent"]!!.jsonObject.mapValues { it.value.jsonPrimitive.content }
    private val catToRule = spec.components["guardCategoryToRule"]!!.jsonObject.mapValues { it.value.jsonPrimitive.content }
    private val sev = mapOf("ACTIVE" to 3, "AMBIGUOUS" to 2, "RESTORED_OR_TEST" to 1, "NONE" to 0)

    /** Only a tech tap can lower the guard. */
    fun applyTechAnswer(g: GuardResult, answer: TechGuardAnswer?): GuardResult {
        if (answer == null) return g
        val to = if (answer == TechGuardAnswer.STILL_CLOSED) "ACTIVE" else "RESTORED_OR_TEST"
        val spans = g.spans.map { if (it.state == "AMBIGUOUS") it.copy(state = to) else it }
        return GuardResult(spans.fold("NONE") { m, s -> if (sev[s.state]!! > sev[m]!!) s.state else m }, spans)
    }

    /** Final class is the more severe of model and guard (D4). Missing impairments are injected. */
    fun applyGuard(findings: List<Finding>, g: GuardResult): List<GuardApplied> {
        val out = findings.map { GuardApplied(it, null, false, false, it.cls) }.toMutableList()
        for (s in g.spans) {
            if (s.state != "ACTIVE" && s.state != "AMBIGUOUS") continue
            val cat = guard.categoryOf(s.subject)
            var idx = out.indexOfFirst { it.span == null && it.finding.comp == catToComp[cat] }
            if (idx < 0) idx = out.indexOfFirst { it.span == null && it.finding.cls == "impairment" }
            if (idx >= 0) {
                val t = out[idx]
                out[idx] = if (t.finding.cls != "impairment") t.copy(finding = t.finding.copy(cls = moreSevere(t.finding.cls, "impairment")), span = s, raised = true) else t.copy(span = s)
            } else {
                val rule = spec.rule(catToRule[cat]!!)!!
                out.add(GuardApplied(Finding(rule.component, "", "impairment", rule.id, "Guard: ${s.subject} ${s.trigger} (from note; confirm)", null), s, true, true, null))
            }
        }
        return out
    }

    /** At most one follow-up per capture (section 7.4). */
    fun chooseFollowUp(f: List<FollowUpInput>): FollowUp? {
        val amb = f.indexOfFirst { it.guardState == "AMBIGUOUS" }
        if (amb >= 0) return FollowUp(amb, "GUARD_CONFIRM", "Is it still closed?", TechGuardAnswer.entries.map { it.chip })
        val noLoc = f.indexOfFirst { it.loc.isEmpty() }
        if (noLoc >= 0 && f[noLoc].finalClass != "observation") return FollowUp(noLoc, "LOCATION", "Where is this?", emptyList())
        var best = -1
        f.forEachIndexed { i, x -> if (x.ask != null && (best < 0 || SEVERITY[x.finalClass]!! > SEVERITY[f[best].finalClass]!!)) best = i }
        return if (best >= 0) FollowUp(best, "MODEL_ASK", f[best].ask!!, listOf("Yes", "No", "Not sure")) else null
    }
    data class FollowUpInput(val guardState: String, val loc: String, val finalClass: String, val ask: String?)

    fun finalize(note: String, parsedOk: Boolean, findings: List<Finding>, g: GuardResult): List<DraftFinding> =
        applyGuard(findings, g).map { a ->
            val gs = a.span?.state ?: "NONE"
            val c = confidence.run(ConfidenceInput(parsedOk, a.finding.rule, a.finding.cls, a.raised, note, gs))
            DraftFinding(a.finding.comp, a.finding.loc, a.finding.cls, a.finding.rule, a.finding.text, a.finding.ask, a.modelClass, gs, a.raised, a.span, a.injected, c)
        }

    private fun follow(d: List<DraftFinding>) = chooseFollowUp(d.map { FollowUpInput(it.guardState, it.loc, it.finalClass, it.ask) })

    suspend fun run(note0: String, ctx: ContextHeader, provider: InferenceProvider, company: List<CompanyRule> = emptyList(), techAnswer: TechGuardAnswer? = null, followUpAnswer: String? = null, mode: InferenceMode = InferenceMode.PREFER_ON_DEVICE): CaptureResult {
        val answer = techAnswer?.chip ?: followUpAnswer
        val note = if (answer != null) "$note0\nTech answer: $answer" else note0
        val g = applyTechAnswer(guard.run(note0), techAnswer)
        val prompt = prompts.build(note, ctx, company, g)
        if (prompt.budget.status != "OK") {
            val d = finalize(note, false, emptyList(), g)
            return CaptureResult(note, prompt, null, false, emptyList(), "", g, d, follow(d), if (prompt.budget.status == "SPLIT_NOTE") "SPLIT_NOTE" else "ERROR", prompt.budget.status)
        }
        val inf = try { provider.structure(prompt.text, note, mode) } catch (e: Exception) {
            val d = finalize(note, false, emptyList(), g)
            return CaptureResult(note, prompt, null, false, emptyList(), "", g, d, follow(d), "ERROR", e.message ?: e.toString())
        }
        val p = parser.parse(inf.json)
        val d = finalize(note, p.ok, p.findings, g)
        return CaptureResult(note, prompt, inf, p.ok, p.errors, inf.json, g, d, follow(d), "OK")
    }
}
