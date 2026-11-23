package dev.elementcall.core

import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.*
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Runs the shared golden vectors in /spec/golden. Same inputs, same expected outputs as TypeScript and Swift. */
class GoldenTest {
    private val specDir = File(System.getProperty("rs.spec") ?: "../../spec")
    private val spec = Spec { File(specDir, it).readText() }
    private val engine = Engine(spec)
    private val mock = MockProvider(engine.caller)

    private fun card(i: JsonObject) = engine.caller.cards.compile(i.s("pack"), CardInput.from(i["card"]!!.jsonObject))
    private fun history(e: JsonElement?) = (e as? JsonArray)?.mapNotNull { LastCycle.from(it) } ?: emptyList()
    private fun strMap(o: JsonObject): Map<String, String?> = o.mapValues { (it.value as? JsonPrimitive)?.takeIf { p -> p.isString }?.content }

    private fun run(area: String, c: JsonObject): JsonElement {
        val i = c["input"]!!.jsonObject
        return when (area) {
            "fmt" -> obj("text" to js(fmt(i.num("value"))))
            "tokens" -> obj("tokens" to jn(engine.prompts.estimate(i.s("text"))))
            "mask" -> engine.mask.run(i.s("text")).let { r -> obj("text" to js(r.text.value), "counts" to JsonObject(r.counts.mapValues { jn(it.value) })) }
            "evidence" -> engine.caller.parser.parse(i.s("note")).let { r -> obj("measurements" to arr(r.measurements.map { it.json() }), "location" to js(r.location)) }
            "card" -> engine.caller.cards.text(card(i)).let { t -> obj("text" to js(t), "tokens" to jn(engine.prompts.estimate(t))) }
            "call" -> engine.caller.call(card(i), i.s("note"), i.sOrNull("modelRaw")?.let { parseCall(it).call }, i.strList("attachments")).json()
            "prompt" -> engine.prompts.build(card(i), i.s("note")).let { p -> obj("text" to js(p.text), "budget" to p.budget.json(), "defects" to arr(p.card.defects.map { js(it.id) })) }
            "parse" -> parseCall(i.s("raw")).json()
            "mock" -> mock.mockCall(engine.prompts.build(card(i), i.s("note")).text, i.s("note"))
            "mockCloud" -> { val fc = FieldCall.from(i["call"]!!.jsonObject); mock.mockCloud(engine.cloud.recheckPayload(fc.pack, fc, i.s("note"), emptyList()).value, CloudKind.valueOf(i.s("kind"))) }
            "recheck" -> { val r = engine.cloud.parseRecheck(i.s("raw")); val call = i["call"]!!.jsonObject
                obj("ok" to jb(r.ok), "doc" to (r.doc?.json() ?: JsonNull), "errors" to arr(r.errors.map { js(it) }), "outcome" to js(Cloud.outcome(call.sOrNull("defect"), intOf(call["cs"]), r.doc))) }
            "record" -> {
                val els = i["elements"]!!.jsonArray.map { val o = it.jsonObject; RecordElement(o.s("id"), o.num("totalQty"), o.s("unit"), intOf(o["lastCs"])) }
                val calls = i["calls"]!!.jsonArray.map { val o = it.jsonObject; RecordCall(o.s("elementId"), intOf(o["cs"]), o.numOrNull("q"), o.bool("changeExplained")) }
                obj("issues" to arr(engine.records.check("bridge", els, calls, strMap(i["record"]!!.jsonObject)).map { it.json() }))
            }
            "queue" -> if (c.s("fn") == "row") Records.queueRow(i["calls"]!!.jsonArray.map { it.jsonObject.s("id") to it.jsonObject.s("outcome") }, i.int("issues")).json()
                else obj("order" to arr(engine.records.queueOrder(i["rows"]!!.jsonArray.map { it.jsonObject.s("id") to it.jsonObject.s("status") }).map { js(it) }))
            "payload" -> {
                val pack = i.s("pack"); val a = i["a"]!!; val b = i["b"]!!
                val text = when (i.s("kind")) {
                    "recheck" -> engine.cloud.recheckPayload(pack, FieldCall.from(a.jsonObject), (b as JsonPrimitive).content, history(i["history"]))
                    "record" -> { val ao = a.jsonObject
                        val bs = BridgeSummary(ao.s("structureId"), ao.s("name"), ao["elements"]!!.jsonArray.map { it.jsonObject.s("id") to it.jsonObject.num("totalQty") }, strMap(ao["record"]!!.jsonObject))
                        engine.cloud.recordPayload(pack, bs, b.jsonArray.map { FieldCall.from(it.jsonObject) to it.jsonObject.s("note") }, history(i["history"])) }
                    else -> engine.cloud.compilePayload(engine.caller.cards.compile(pack, CardInput.from(a.jsonObject)), history(b))
                }
                obj("text" to js(text.value))
            }
            "csv" -> obj("csv" to js(Csv.toCsv(i["rows"]!!.jsonArray.map { r -> r.jsonObject.mapValues { it.value.jsonPrimitive.content } })))
            "recordParse" -> engine.cloud.parseRecord(i.s("raw")).let { r -> obj("ok" to jb(r.ok), "issues" to arr(r.issues.map { it.json() }), "narrative" to js(r.narrative), "errors" to arr(r.errors.map { js(it) })) }
            else -> js("unknown area $area")
        }
    }

    @Test fun allGoldenVectors() {
        val files = File(specDir, "golden").listFiles()!!.filter { it.name.endsWith(".json") && it.name != "inputs.json" }.sortedBy { it.name }
        var total = 0; val failures = ArrayList<String>()
        for (f in files) {
            val g = Json.parseToJsonElement(f.readText()).jsonObject
            val area = g.s("area")
            for (c in g["cases"]!!.jsonArray) { total++; val co = c.jsonObject; val got = run(area, co)
                if (!jsonEq(got, co["expected"]!!)) failures.add("$area ${co.s("id")}:\n  got      ${stringify(got)}\n  expected ${stringify(co["expected"]!!)}") }
        }
        assertTrue("too few vectors", total > 100)
        assertTrue("${failures.size}/$total golden failures:\n" + failures.take(10).joinToString("\n"), failures.isEmpty())
        println("golden: $total/$total pass")
    }

    @Test fun demoFlowWithMock() = runBlocking {
        val deck = engine.caller.cards.compile("bridge", CardInput("33-0142", "County Rd 18", "12", 4200.0, false, LastCycle(2024, 1, 0.0, null, "No cracking noted."), emptyList()))
        assertEquals(4, engine.live(deck, "unsealed map cracking span 2 near north joint, about 40 sf").primary)
        val r = engine.run(deck, "map cracking span 2, 40 sf, 0.02 in", mock)
        assertEquals("MOCK", r.inference?.source); assertEquals(2, r.result.cs); assertTrue(r.schemaValid)
    }
}
