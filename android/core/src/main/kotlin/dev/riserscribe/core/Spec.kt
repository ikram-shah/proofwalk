package dev.riserscribe.core

import kotlinx.serialization.json.*

/** Reads a spec file by name (e.g. "guard.json"). JVM tests read /spec; the app reads assets/spec. */
fun interface SpecSource { fun read(name: String): String }

/** The shared JSON spec, parsed once. Every platform loads the same files. */
class Spec(private val src: SpecSource) {
    private fun obj(name: String): JsonObject = Json.parseToJsonElement(src.read(name)).jsonObject
    val spec = obj("spec.json")
    val guard = obj("guard.json")
    val mask = obj("mask.json")
    val confidence = obj("confidence.json")
    val budget = obj("budget.json")
    val deadlines = obj("deadlines.json")
    val rulePack = obj("rulepack.fl.v1.json")
    val fewshot = obj("fewshot.json")
    val notices = obj("notice_templates.json")
    val rcDefaults = obj("remoteconfig.defaults.json")
    val components = obj("components.json")
    val mock = obj("mock.json")
    val structureTemplate: String = src.read("prompts/structure.txt")
    val secondOpinionTemplate: String = src.read("prompts/second_opinion.txt")
    val closeCheckTemplate: String = src.read("prompts/close_check.txt")

    val promptVersion: String get() = spec["promptVersion"]!!.jsonPrimitive.content
    val rulePackVersion: String get() = spec["rulePackVersion"]!!.jsonPrimitive.content
    val maxFindings: Int get() = spec["maxFindings"]!!.jsonPrimitive.int
    val jurisdictions: List<String> get() = spec["jurisdictions"]!!.jsonArray.map { it.jsonPrimitive.content }
    fun enum(name: String): List<String> = spec["enums"]!!.jsonObject[name]!!.jsonArray.map { it.jsonPrimitive.content }
    val rules: List<RuleLine> by lazy {
        rulePack["rules"]!!.jsonArray.map {
            val o = it.jsonObject
            RuleLine(o.s("id"), o.s("class"), o.s("component"), o.s("summary"), o["jurisdictionSensitive"]!!.jsonPrimitive.boolean, o.s("cite"), o.s("reviewStatus"))
        }
    }
    private val ruleIndex by lazy { rules.associateBy { it.id } }
    fun rule(id: String): RuleLine? = ruleIndex[id]
}

internal fun JsonObject.s(k: String): String = this[k]!!.jsonPrimitive.content
internal fun JsonElement.strings(): List<String> = jsonArray.map { it.jsonPrimitive.content }
internal fun JsonObject.strList(k: String): List<String> = this[k]!!.strings()

data class RuleLine(val id: String, val cls: String, val component: String, val summary: String, val jurisdictionSensitive: Boolean, val cite: String, val reviewStatus: String) {
    fun compact() = "$id|$cls|$component|$summary"
}

val SEVERITY = mapOf("observation" to 0, "noncritical" to 1, "critical" to 2, "impairment" to 3)
fun moreSevere(a: String, b: String): String = if ((SEVERITY[a] ?: 0) >= (SEVERITY[b] ?: 0)) a else b
