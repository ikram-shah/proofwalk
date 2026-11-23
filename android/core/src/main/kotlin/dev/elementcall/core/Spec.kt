package dev.elementcall.core

import kotlinx.serialization.json.*

/** Reads a spec file by name (e.g. "evidence.json"). JVM tests read /spec; the app reads assets/spec. */
fun interface SpecSource { fun read(name: String): String }

data class Band(val cs: Int, val below: Double?, val atMost: Double?)
data class MeasureRule(val kind: String, val bands: List<Band>)
data class Cue(val phrase: String, val cs: Int)
data class Defect(val id: String, val name: String, val keywords: List<String>, val cells: Map<String, String>, val measure: List<MeasureRule>, val cues: List<Cue>, val evidence: Map<String, List<Int>>, val verified: Boolean, val cite: String)
data class ElementDef(val id: String, val name: String, val unit: String, val defects: List<String>)
data class Detect(val defect: Boolean, val location: Boolean, val measure: List<String>?, val any: List<String>?, val attachment: String?, val requireAny: List<String>?, val requireAttachment: String?)
data class EvidenceItem(val id: Int, val key: String, val label: String, val why: String, val detect: Detect)
data class RecordItem(val id: String, val label: String)

class RulePack(j: JsonObject) {
    private fun cues(a: JsonElement?) = a?.jsonArray?.map { Cue(it.jsonObject.s("phrase"), it.jsonObject.int("cs")) } ?: emptyList()
    val pack = j.s("pack"); val version = j.s("version"); val title = j.s("title"); val levelPrefix = j.s("levelPrefix"); val source = j.s("source")
    val levels: Map<String, String> = j["levels"]!!.jsonObject.mapValues { it.value.jsonPrimitive.content }
    val evidence: List<EvidenceItem> = j["evidence"]!!.jsonArray.map { val e = it.jsonObject; val d = e["detect"]!!.jsonObject
        EvidenceItem(e.int("id"), e.s("key"), e.s("label"), e.s("why"), Detect((d["defect"] as? JsonPrimitive)?.boolean ?: false, (d["location"] as? JsonPrimitive)?.boolean ?: false,
            d["measure"]?.strings(), d["any"]?.strings(), d.sOrNull("attachment"), d["requireAny"]?.strings(), d.sOrNull("requireAttachment"))) }
    val clearPhrases: List<String> = j.strList("clearPhrases")
    val always: List<Int> = j["always"]!!.jsonArray.map { it.jsonPrimitive.int }
    val changeEvidence: List<Int> = j["changeEvidence"]!!.jsonArray.map { it.jsonPrimitive.int }
    val priority: List<Int> = j["priority"]!!.jsonArray.map { it.jsonPrimitive.int }
    val cues: List<Cue> = cues(j["cues"])
    val criticalCues: List<String> = j.strList("criticalCues")
    val recordItems: List<RecordItem> = j["recordItems"]!!.jsonArray.map { RecordItem(it.jsonObject.s("id"), it.jsonObject.s("label")) }
    val elements: List<ElementDef> = j["elements"]!!.jsonArray.map { val o = it.jsonObject; ElementDef(o.s("id"), o.s("name"), o.s("unit"), o.strList("defects")) }
    val defects: List<Defect> = j["defects"]!!.jsonArray.map { val d = it.jsonObject
        Defect(d.s("id"), d.s("name"), d.strList("keywords"), d["cells"]!!.jsonObject.mapValues { c -> c.value.jsonPrimitive.content },
            d["measure"]!!.jsonArray.map { m -> val mo = m.jsonObject; MeasureRule(mo.s("kind"), mo["bands"]!!.jsonArray.map { b -> val bo = b.jsonObject; Band(bo.int("cs"), bo.numOrNull("below"), bo.numOrNull("atMost")) }) },
            cues(d["cues"]), d["evidence"]!!.jsonObject.mapValues { e -> e.value.jsonArray.map { x -> x.jsonPrimitive.int } }, d.bool("verified"), d.s("cite")) }
    fun defect(id: String) = defects.firstOrNull { it.id == id }
    fun element(id: String) = elements.firstOrNull { it.id == id }
    /** "CS2" for bridges, "Moderate" for packs without a prefix. */
    fun levelName(cs: Int) = if (levelPrefix.isEmpty()) levels[cs.toString()] ?: cs.toString() else "$levelPrefix$cs"
    fun levelLong(cs: Int) = if (levelPrefix.isEmpty()) levels[cs.toString()] ?: cs.toString() else "$levelPrefix$cs ${levels[cs.toString()]}"
}

/** The shared JSON spec, parsed once. Every platform loads the same files. */
class Spec(private val src: SpecSource) {
    private fun obj(name: String): JsonObject = Json.parseToJsonElement(src.read(name)).jsonObject
    val spec = obj("spec.json")
    private val files = spec["files"]!!.jsonObject
    private fun f(k: String) = files.s(k)
    val evidence = obj(f("evidence")); val mask = obj(f("mask")); val confidence = obj(f("confidence")); val budget = obj(f("budget")); val mock = obj(f("mock"))
    val rcDefaults = obj(f("remoteConfigDefaults"))
    val schemaOnDevice = obj(f("schemaOnDevice")); val schemaRecheck = obj(f("schemaRecheck")); val schemaRecord = obj(f("schemaRecord")); val schemaCard = obj(f("schemaCard"))
    private val prompts = files["prompts"]!!.jsonObject
    val callTemplate = src.read(prompts.s("call")); val compileTemplate = src.read(prompts.s("compileCard"))
    val recheckTemplate = src.read(prompts.s("recheck")); val recordTemplate = src.read(prompts.s("recordCheck"))
    val packs: Map<String, RulePack> = files["packs"]!!.jsonObject.mapValues { RulePack(obj(it.value.jsonPrimitive.content)) }

    fun pack(name: String): RulePack = packs[name] ?: throw IllegalArgumentException("unknown rule pack $name")
    val promptVersion: String get() = spec.s("promptVersion")
    val rulePackVersion: String get() = spec.s("rulePackVersion")
    val maxOutputTokens: Int get() = spec.int("maxOutputTokens")
    fun enum(name: String): List<String> = spec["enums"]!!.jsonObject.strList(name)
}
