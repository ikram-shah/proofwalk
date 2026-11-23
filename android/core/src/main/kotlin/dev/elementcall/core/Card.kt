package dev.elementcall.core

import kotlinx.serialization.json.*

data class LastCycle(val year: Int, val cs: Int, val qty: Double, val defect: String?, val note: String) {
    fun json() = obj("year" to jn(year), "cs" to jn(cs), "qty" to jd(qty), "defect" to js(defect), "note" to js(note))
    companion object { fun from(e: JsonElement?): LastCycle? { val o = e as? JsonObject ?: return null; return LastCycle(o.int("year"), o.int("cs"), o.num("qty"), o.sOrNull("defect"), o.s("note")) } }
}
data class CardInput(val structureId: String, val bridgeName: String, val elementId: String, val totalQty: Double, val fractureCritical: Boolean, val last: LastCycle?, val overrides: List<String>) {
    companion object { fun from(o: JsonObject) = CardInput(o.s("structureId"), o.s("bridgeName"), o.s("elementId"), o.num("totalQty"), o.bool("fractureCritical"), LastCycle.from(o["last"]), o.strList("overrides")) }
}
data class CardDefect(val id: String, val name: String, val cells: Map<String, String>, val bands: String, val needs: Map<String, List<Int>>)
data class CardElement(val id: String, val name: String, val unit: String, val totalQty: Double, val fractureCritical: Boolean)
data class Card(val pack: String, val structureId: String, val bridgeName: String, val element: CardElement, val last: LastCycle?, val defects: List<CardDefect>, val evidence: List<Pair<Int, String>>, val overrides: List<String>) {
    /** Same key order as TypeScript JSON.stringify of the card. */
    fun json(): JsonObject {
        fun <T> keys(m: Map<String, T>) = m.keys.sortedBy { it.toIntOrNull() ?: 0 }
        return obj("pack" to js(pack), "structureId" to js(structureId), "bridgeName" to js(bridgeName),
            "element" to obj("id" to js(element.id), "name" to js(element.name), "unit" to js(element.unit), "totalQty" to jd(element.totalQty), "fractureCritical" to jb(element.fractureCritical)),
            "last" to (last?.json() ?: JsonNull),
            "defects" to arr(defects.map { d -> obj("id" to js(d.id), "name" to js(d.name), "cells" to JsonObject(linkedMapOf(*keys(d.cells).map { it to js(d.cells[it]) }.toTypedArray())), "bands" to js(d.bands),
                "needs" to JsonObject(linkedMapOf(*keys(d.needs).map { k -> k to arr(d.needs[k]!!.map { jn(it) }) }.toTypedArray()))) }),
            "evidence" to arr(evidence.map { obj("id" to jn(it.first), "label" to js(it.second)) }),
            "overrides" to arr(overrides.map { js(it) }))
    }
}

val UNITS = mapOf("width" to "in", "thickness" to "in", "depth" to "in", "diameter" to "in", "area" to "sf", "length" to "ft", "count" to "ea", "pct" to "%")

class Cards(private val spec: Spec) {
    /** Night-before card, compiled in code from the rule pack and last cycle. */
    fun compile(packName: String, i: CardInput): Card {
        val p = spec.pack(packName)
        val el = p.element(i.elementId) ?: throw IllegalArgumentException("element ${i.elementId} not in pack $packName")
        val defects = el.defects.map { id -> val d = p.defect(id)!!; CardDefect(d.id, d.name, d.cells, d.measure.joinToString("; ") { bandsText(p, it.kind, it.bands) }, d.evidence) }
        return Card(packName, i.structureId, i.bridgeName, CardElement(el.id, el.name, el.unit, i.totalQty, i.fractureCritical), i.last, defects, p.evidence.map { it.id to it.label }, i.overrides)
    }
    /** The card as the on-device model sees it. */
    fun text(card: Card): String {
        val p = spec.pack(card.pack); val el = card.element; val l = ArrayList<String>()
        l.add("PACK ${card.pack} | STRUCTURE ${card.structureId} ${card.bridgeName}")
        l.add("ELEMENT ${el.id} ${el.name} | unit ${el.unit} | total ${fmt(el.totalQty)} | fracture critical: ${if (el.fractureCritical) "yes" else "no"}")
        val last = card.last
        l.add(if (last != null) "LAST ${last.year}: ${p.levelName(last.cs)} ${fmt(last.qty)} ${el.unit}, defect ${last.defect ?: "none"}. Note: ${last.note}" else "LAST none")
        l.add("LEVELS " + (1..4).joinToString(", ") { p.levelLong(it) })
        l.add("EVIDENCE " + card.evidence.joinToString("; ") { "${it.first} ${it.second}" })
        for (d in card.defects) {
            l.add("DEFECT ${d.id} ${d.name}")
            for (k in 1..4) { val c = d.cells[k.toString()]; if (c != null && c != "-") l.add(" ${p.levelName(k)}: $c") }
            if (d.bands.isNotEmpty()) l.add(" bands ${d.bands}")
            val needs = d.needs.keys.sorted().filter { d.needs[it]!!.isNotEmpty() }.map { "${p.levelName(it.toInt())}: ${d.needs[it]!!.joinToString(",")}" }
            if (needs.isNotEmpty()) l.add(" needs " + needs.joinToString("; "))
        }
        for (o in card.overrides) l.add("RULE $o")
        return l.joinToString("\n")
    }
    companion object {
        fun bandsText(p: RulePack, kind: String, bands: List<Band>): String {
            val unit = UNITS[kind] ?: ""; val parts = ArrayList<String>(); var prev: Double? = null
            for (b in bands) {
                val lv = p.levelName(b.cs)
                when {
                    b.below != null -> { parts.add("$lv <${fmt(b.below)}"); prev = b.below }
                    b.atMost != null -> { parts.add("$lv <=${fmt(b.atMost)}"); prev = b.atMost }
                    else -> parts.add(prev?.let { "$lv >${fmt(it)}" } ?: lv)
                }
            }
            return "$kind${if (unit.isEmpty()) "" else " $unit"}: ${parts.joinToString(", ")}"
        }
    }
}
