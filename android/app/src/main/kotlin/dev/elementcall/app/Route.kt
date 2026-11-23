package dev.elementcall.app

import dev.elementcall.core.CardInput
import dev.elementcall.core.LastCycle
import kotlinx.serialization.json.*

data class ElementRec(val id: String, val totalQty: Double, val fractureCritical: Boolean)
data class BridgeRec(val id: String, val name: String, val status: String, val routeOrder: Int, val pack: String, val elements: List<ElementRec>, val demoNotes: List<Pair<String, String>>)

/** Today's route from the shared seed.json (same file as web, iOS and the emulator). Pure Kotlin, unit-tested on the JVM. */
class Route(seedJson: String) {
    val bridges: List<BridgeRec>
    private val history = HashMap<String, LastCycle>()
    private val overrides = ArrayList<Pair<String?, String>>()
    init {
        val docs = Json.parseToJsonElement(seedJson).jsonObject["docs"]!!.jsonObject
        val bs = ArrayList<BridgeRec>()
        for ((path, v) in docs) {
            val p = path.split("/"); val o = v.jsonObject
            fun s(k: String) = (o[k] as? JsonPrimitive)?.contentOrNull
            if (p.size == 4 && p[2] == "bridges") bs.add(BridgeRec(p[3], s("name") ?: "", s("status") ?: "", (o["routeOrder"] as? JsonPrimitive)?.intOrNull ?: 0, s("pack") ?: "bridge",
                o["elements"]!!.jsonArray.map { e -> val eo = e.jsonObject; ElementRec(eo["id"]!!.jsonPrimitive.content, eo["totalQty"]!!.jsonPrimitive.double, eo["fractureCritical"]?.jsonPrimitive?.booleanOrNull ?: false) },
                (o["demoNotes"] as? JsonArray)?.map { d -> d.jsonObject["elementId"]!!.jsonPrimitive.content to d.jsonObject["note"]!!.jsonPrimitive.content } ?: emptyList()))
            if (p.size == 6 && p[2] == "bridges" && p[4] == "history") {
                val key = "${p[3]}/${s("elementId")}"; val year = o["year"]!!.jsonPrimitive.int
                if ((history[key]?.year ?: 0) < year) history[key] = LastCycle(year, o["cs"]!!.jsonPrimitive.int, o["qty"]!!.jsonPrimitive.double, s("defect"), s("note") ?: "")
            }
            if (p.size == 4 && p[2] == "overrides") overrides.add(s("elementId") to (s("text") ?: ""))
        }
        bridges = bs.sortedBy { it.routeOrder }
    }
    val today get() = bridges.filter { it.status == "today" }
    fun cardInput(sid: String, eid: String): CardInput? {
        val b = bridges.firstOrNull { it.id == sid } ?: return null; val e = b.elements.firstOrNull { it.id == eid } ?: return null
        return CardInput(b.id, b.name, e.id, e.totalQty, e.fractureCritical, history["$sid/$eid"], overrides.filter { it.first == null || it.first == eid }.map { it.second })
    }
}
