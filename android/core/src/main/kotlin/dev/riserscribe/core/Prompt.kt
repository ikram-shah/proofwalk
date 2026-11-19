package dev.riserscribe.core

import kotlinx.serialization.json.*

data class ContextHeader(val systemType: String, val occupancyHazard: String, val sprinklered: String)
data class CompanyRule(val id: String, val component: String, val pattern: String, val correctedClass: String, val ruleId: String, val reason: String)
data class Example(val id: String, val context: String, val note: String, val output: JsonObject)
data class BuiltPrompt(val text: String, val budget: BudgetResult, val matched: List<String>, val guard: GuardResult, val ruleIds: List<String>, val fewshotIds: List<String>, val companyIds: List<String>, val promptVersion: String)

class PromptBuilder(private val spec: Spec, private val text: Text = Text(spec), private val guard: Guard = Guard(spec, text), private val budget: Budget = Budget(spec)) {
    private val keywords = spec.components["keywords"]!!.jsonObject.mapValues { it.value.strings() }
    private val catToComp = spec.components["guardCategoryToComponent"]!!.jsonObject.mapValues { it.value.jsonPrimitive.content }
    val examples: List<Example> = spec.fewshot["examples"]!!.jsonArray.map { val o = it.jsonObject; Example(o.s("id"), o.s("context"), o.s("note"), o["output"]!!.jsonObject) }

    /** Components mentioned in a note, in component-list order, plus those implied by guard spans. */
    fun matchComponents(note: String, g: GuardResult? = null): List<String> {
        val toks = text.tokens(text.preNormalize(note))
        val set = HashSet<String>()
        for ((c, kw) in keywords) if (Text.findPhrases(toks, kw).isNotEmpty()) set.add(c)
        g?.spans?.forEach { s -> catToComp[guard.categoryOf(s.subject)]?.let { set.add(it) } }
        return keywords.keys.filter { it in set }
    }

    fun contextLine(c: ContextHeader): String {
        var hz = c.occupancyHazard.replaceFirst("_", " hazard ")
        hz = Regex("^(light|storage)$").replace(hz) { "${it.groupValues[1]} hazard" }
        if (!hz.contains("hazard")) hz += " hazard"
        return "${c.systemType} system, $hz, ${if (c.sprinklered == "full") "fully" else "partially"} sprinklered"
    }
    fun exampleText(e: Example) = "NOTE: ${e.note}\nCONTEXT: ${e.context}\nJSON: ${e.output}"
    fun companyRuleLine(r: CompanyRule) = "- \"${r.pattern}\" -> ${r.ruleId} (${r.correctedClass}): ${r.reason}"

    private fun <T> rank(items: List<T>, comps: (T) -> List<String>, matched: List<String>): List<T> =
        items.withIndex().sortedWith(compareByDescending<IndexedValue<T>> { iv -> comps(iv.value).toSet().count { it in matched } }.thenBy { it.index }).map { it.value }

    /** Assemble the on-device structuring prompt within the token budget (sections 5.2, 7.5). */
    fun build(note: String, ctx: ContextHeader, company: List<CompanyRule> = emptyList(), g: GuardResult? = null): BuiltPrompt {
        val gr = g ?: guard.run(note)
        val matched = matchComponents(note, gr)
        val ex = rank(examples, { e -> e.output["f"]!!.jsonArray.map { it.jsonObject.s("comp") }.ifEmpty { listOf("other") } }, matched)
        val comp = rank(company, { listOf(it.component) }, matched)
        val rules = spec.rules
        val ctxText = contextLine(ctx)
        val system = spec.structureTemplate.split("RULES (id|class")[0]
        val plan = budget.plan(BudgetInput(
            system = budget.estimate(system), context = budget.estimate(ctxText), note = budget.estimate(note),
            rules = rules.map { BudgetRule(budget.estimate(it.compact() + "\n"), it.component, it.cls) },
            company = comp.map { budget.estimate(companyRuleLine(it) + "\n") },
            fewshot = ex.map { budget.estimate(exampleText(it) + "\n") },
            matchedComponents = matched))
        val keptRules = plan.rulesKept.map { rules[it] }
        val keptCompany = comp.take(plan.companyKept)
        val keptEx = ex.take(plan.fewshotKept)
        val textOut = spec.structureTemplate
            .replaceFirst("{{RULES}}", keptRules.joinToString("\n") { it.compact() })
            .replaceFirst("{{COMPANY_RULES}}", if (keptCompany.isNotEmpty()) "COMPANY RULES (a senior tech set these; follow them):\n" + keptCompany.joinToString("\n") { companyRuleLine(it) } else "")
            .replaceFirst("{{FEWSHOT}}", keptEx.joinToString("\n") { exampleText(it) })
            .replaceFirst("{{CONTEXT}}", ctxText)
            .replaceFirst("{{NOTE}}", note)
        return BuiltPrompt(textOut, plan, matched, gr, keptRules.map { it.id }, keptEx.map { it.id }, keptCompany.map { it.id }, spec.promptVersion)
    }

    /** Split a note at sentence boundaries into parts that each fit maxTokens. */
    fun splitNote(note: String, maxTokens: Int = 400): List<String> {
        val parts = note.split(Regex("(?<=[.;!?\\n])")).map { it.trim() }.filter { it.isNotEmpty() }
        val out = ArrayList<String>(); var cur = ""
        for (p in parts) {
            val next = if (cur.isNotEmpty()) "$cur $p" else p
            if (cur.isNotEmpty() && budget.estimate(next) > maxTokens) { out.add(cur); cur = p } else cur = next
        }
        if (cur.isNotEmpty()) out.add(cur)
        return out
    }
}
