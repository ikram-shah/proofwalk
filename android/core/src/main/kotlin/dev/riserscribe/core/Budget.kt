package dev.riserscribe.core

import kotlinx.serialization.json.*
import kotlin.math.ceil

data class BudgetRule(val tokens: Int, val component: String, val cls: String)
data class BudgetInput(val system: Int, val context: Int, val note: Int, val rules: List<BudgetRule>, val company: List<Int>, val fewshot: List<Int>, val matchedComponents: List<String>)
data class BudgetResult(val status: String, val total: Int, val steps: List<String>, val rulesKept: List<Int>, val companyKept: Int, val fewshotKept: Int)

/** Token budget with the trim order of section 7.5. */
class Budget(spec: Spec) {
    private val b = spec.budget
    private val bytesPerToken = b["bytesPerToken"]!!.jsonPrimitive.int
    private val window = b["contextWindow"]!!.jsonPrimitive.int
    private val output = b["outputTokens"]!!.jsonPrimitive.int
    private val overhead = b["schemaOverhead"]!!.jsonPrimitive.int
    private val caps = b["caps"]!!.jsonObject.mapValues { it.value.jsonPrimitive.int }
    private val initial = b["initial"]!!.jsonObject.mapValues { it.value.jsonPrimitive.int }
    private val trimmed = b["trimmed"]!!.jsonObject.mapValues { it.value.jsonPrimitive.int }

    fun estimate(s: String): Int = ceil(s.toByteArray(Charsets.UTF_8).size / bytesPerToken.toDouble()).toInt()

    fun plan(i: BudgetInput): BudgetResult {
        var fewshot = i.fewshot.take(initial["fewshot"]!!)
        var company = i.company.take(initial["company"]!!)
        var rulesKept = i.rules.indices.toList()
        val steps = ArrayList<String>()
        fun ruleSum() = rulesKept.sumOf { i.rules[it].tokens }
        fun total() = i.system + ruleSum() + company.sum() + fewshot.sum() + i.context + i.note + overhead + output
        fun over() = total() > window
        fun res(s: String) = BudgetResult(s, total(), steps.toList(), rulesKept, company.size, fewshot.size)

        if (i.system > caps["system"]!! || i.context > caps["context"]!!) return res("CONFIG_ERROR")
        if (over() || fewshot.sum() > caps["fewshot"]!!) {
            val n = minOf(fewshot.size, trimmed["fewshot"]!!); if (n < fewshot.size) { fewshot = fewshot.take(n); steps.add("fewshot") }
        }
        if (over() || company.sum() > caps["company"]!!) {
            val n = minOf(company.size, trimmed["company"]!!); if (n < company.size) { company = company.take(n); steps.add("company") }
        }
        if (over() || ruleSum() > caps["rules"]!!) {
            val kept = rulesKept.filter { i.rules[it].component in i.matchedComponents || i.rules[it].cls == "impairment" }
            if (kept.size < rulesKept.size) { rulesKept = kept; steps.add("rules") }
        }
        if (i.note > caps["note"]!! || over()) { steps.add("split"); return res("SPLIT_NOTE") }
        return res("OK")
    }
}
