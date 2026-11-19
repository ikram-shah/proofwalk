package dev.riserscribe.core

import kotlinx.serialization.json.*

data class ConfidenceInput(val schemaValid: Boolean, val rule: String, val finalClass: String, val guardRaised: Boolean, val span: String, val guardState: String)
data class ConfidenceResult(val checks: LinkedHashMap<String, Boolean>, val failed: Int, val label: String, val secondOpinion: Boolean)

/** Code-computed confidence (section 7.3, D5). Never model self-report. */
class Confidence(private val spec: Spec) {
    private val amb = spec.confidence["ambiguity"]!!.jsonObject
    private val chars = amb.strList("chars"); private val words = amb.strList("words"); private val prefixes = amb.strList("prefixes")

    fun hasAmbiguity(span: String): Boolean {
        val low = span.lowercase()
        if (chars.any { low.contains(it) }) return true
        val toks = Text.rawTokens(low)
        if (Text.findPhrases(toks, words).isNotEmpty()) return true
        return toks.any { t -> prefixes.any { t.startsWith(it) } }
    }

    fun run(i: ConfidenceInput): ConfidenceResult {
        val rule = spec.rule(i.rule)
        val checks = linkedMapOf(
            "schemaValid" to i.schemaValid,
            "ruleVerified" to (rule != null && (rule.cls == i.finalClass || i.guardRaised)),
            "noAmbiguity" to !hasAmbiguity(i.span),
            "notJurisdictionSensitive" to (rule != null && !rule.jurisdictionSensitive),
            "guardNotAmbiguous" to (i.guardState != "AMBIGUOUS"),
        )
        val failed = checks.values.count { !it }
        val severe = i.finalClass == "critical" || i.finalClass == "impairment"
        val label = when {
            !checks["schemaValid"]!! || !checks["guardNotAmbiguous"]!! || failed >= 2 -> "NEEDS_CALL"
            failed == 1 || severe -> "CHECK"
            else -> "READY"
        }
        val second = label != "READY" || severe || (rule != null && rule.jurisdictionSensitive)
        return ConfidenceResult(checks, failed, label, second)
    }
}
