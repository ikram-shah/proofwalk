package dev.riserscribe.core

import kotlinx.serialization.json.*
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Runs the shared golden vectors in /spec/golden. Same inputs, same expected outputs as TypeScript and Swift. */
class GoldenTest {
    private val specDir = File(System.getProperty("rs.spec") ?: "../../spec")
    private val spec = Spec { File(specDir, it).readText() }
    private val capture = Capture(spec)
    private val mask = Mask(spec)
    private val budget = Budget(spec)
    private val dl = DeadlineCalc(spec)
    private val notices = Notices(spec)

    private fun cases(area: String) = Json.parseToJsonElement(File(specDir, "golden/$area.json").readText()).jsonObject["cases"]!!.jsonArray.map { it.jsonObject }
    private fun JsonObject.str(k: String) = this[k]!!.jsonPrimitive.content
    private fun JsonObject.strOrNull(k: String) = (this[k] as? JsonPrimitive)?.contentOrNull
    private fun js(v: String?): JsonElement = if (v == null) JsonNull else JsonPrimitive(v)

    private fun guardJson(g: GuardResult) = buildJsonObject {
        put("state", g.state)
        put("spans", JsonArray(g.spans.map { s -> buildJsonObject { put("sentence", s.sentence); put("state", s.state); put("subject", s.subject); put("trigger", s.trigger); put("qualifier", js(s.qualifier)) } }))
    }
    private fun noticeJson(n: Notice?): JsonElement = if (n == null) JsonNull else buildJsonObject { put("dueAt", n.dueAt); put("text", n.text); n.status?.let { put("status", it) } }
    private fun deadlinesJson(d: Deadlines) = buildJsonObject {
        put("supported", d.supported); put("class", d.cls); put("tag", d.tag); put("owner", noticeJson(d.owner)); put("ahj", noticeJson(d.ahj)); put("cite", js(d.cite))
    }
    private fun findingJson(f: Finding) = buildJsonObject { put("comp", f.comp); put("loc", f.loc); put("cls", f.cls); put("rule", f.rule); put("text", f.text); put("ask", js(f.ask)) }
    private fun findingOf(o: JsonObject) = Finding(o.str("comp"), o.str("loc"), o.str("cls"), o.str("rule"), o.str("text"), o.strOrNull("ask"))

    private fun run(area: String, c: JsonObject): JsonElement {
        val i = c["input"]!!.jsonObject
        return when (area) {
            "guard" -> guardJson(capture.guard.run(i.str("note")))
            "mask" -> mask.run(i.str("text")).let { r -> buildJsonObject { put("text", r.text.value); put("counts", JsonObject(r.counts.mapValues { JsonPrimitive(it.value) })) } }
            "confidence" -> capture.confidence.run(ConfidenceInput(i["schemaValid"]!!.jsonPrimitive.boolean, i.str("rule"), i.str("finalClass"), i["guardRaised"]!!.jsonPrimitive.boolean, i.str("span"), i.str("guardState"))).let { r ->
                buildJsonObject { put("checks", JsonObject(r.checks.mapValues { JsonPrimitive(it.value) })); put("failed", r.failed); put("label", r.label); put("secondOpinion", r.secondOpinion) } }
            "tokens" -> buildJsonObject { put("tokens", budget.estimate(i.str("text"))) }
            "budget" -> budget.plan(BudgetInput(i["system"]!!.jsonPrimitive.int, i["context"]!!.jsonPrimitive.int, i["note"]!!.jsonPrimitive.int,
                    i["rules"]!!.jsonArray.map { val o = it.jsonObject; BudgetRule(o["tokens"]!!.jsonPrimitive.int, o.str("component"), o.str("class")) },
                    i["company"]!!.jsonArray.map { it.jsonPrimitive.int }, i["fewshot"]!!.jsonArray.map { it.jsonPrimitive.int }, i["matchedComponents"]!!.strings())).let { r ->
                buildJsonObject { put("status", r.status); put("total", r.total); put("steps", JsonArray(r.steps.map(::JsonPrimitive))); put("rulesKept", JsonArray(r.rulesKept.map(::JsonPrimitive))); put("companyKept", r.companyKept); put("fewshotKept", r.fewshotKept) } }
            "deadlines" -> when (c.str("fn")) {
                "deadlines" -> deadlinesJson(dl.compute(i.str("cls"), i.str("jurisdiction"), i.str("foundAt"), i.strOrNull("correctedAt")))
                "escalate" -> deadlinesJson(dl.escalate(dl.compute(i.str("from"), i.str("jurisdiction"), i.str("foundAt")), i.str("to"), i.str("jurisdiction"), i.str("foundAt")))
                else -> buildJsonObject { put("text", dl.countdown(i.str("dueAt"), i.str("now"))) }
            }
            "csv" -> buildJsonObject { put("csv", Csv.toCsv(i["rows"]!!.jsonArray.map { r -> r.jsonObject.mapValues { it.value.jsonPrimitive.content } })) }
            "notice" -> notices.notice(i.str("kind"), i["slots"]!!.jsonObject.mapValues { it.value.jsonPrimitive.contentOrNull }).let { (s, b) -> buildJsonObject { put("subject", s); put("body", b) } }
            "parse" -> capture.parser.parse(i.str("raw")).let { r -> buildJsonObject { put("ok", r.ok); put("doc", buildJsonObject { put("f", JsonArray(r.findings.map(::findingJson))) }); put("errors", JsonArray(r.errors.map(::JsonPrimitive))) } }
            "applyGuard" -> JsonArray(capture.applyGuard(i["findings"]!!.jsonArray.map { findingOf(it.jsonObject) }, capture.guard.run(i.str("note"))).map { a ->
                buildJsonObject { put("finding", findingJson(a.finding)); put("guardState", a.span?.state ?: "NONE"); put("raised", a.raised); put("injected", a.injected) } })
            "followUp" -> capture.chooseFollowUp(i["findings"]!!.jsonArray.map { val o = it.jsonObject; Capture.FollowUpInput(o.str("guardState"), o.str("loc"), o.str("finalClass"), o.strOrNull("ask")) }).let { f ->
                if (f == null) JsonNull else buildJsonObject { put("findingIndex", f.findingIndex); put("kind", f.kind); put("question", f.question); put("chips", JsonArray(f.chips.map(::JsonPrimitive))) } }
            "splitNote" -> buildJsonObject { put("parts", JsonArray(capture.prompts.splitNote(i.str("note"), i["maxTokens"]!!.jsonPrimitive.int).map(::JsonPrimitive))) }
            "review" -> reviewCase(c)
            else -> error("unknown area $area")
        }
    }

    private val review = Review(spec)
    private fun escJson(e: Escalation) = buildJsonObject { put("from", e.from); put("to", e.to); put("at", e.at); put("by", e.by) }
    private fun proposalJson(p: Proposal) = buildJsonObject {
        put("findingId", p.findingId); put("stale", p.stale); put("cite", js(p.cite)); put("reason", p.reason); put("type", p.type); put("from", js(p.from)); put("to", js(p.to))
        put("escalation", p.escalation); put("adviceOnly", p.adviceOnly); put("label", p.label)
    }
    private fun proposalOf(o: JsonObject) = Proposal(o.str("findingId"), o.str("type"), o.strOrNull("from"), o.strOrNull("to"), o["escalation"]!!.jsonPrimitive.boolean, o["adviceOnly"]!!.jsonPrimitive.boolean, o["stale"]!!.jsonPrimitive.boolean, o.strOrNull("cite"), o.str("reason"), o.str("label"))
    private fun historyOf(o: JsonObject) = HistoryItem(o.str("id"), o.str("inspectionDate"), o.str("rule"), o.str("class"), o.str("component"), o.str("location"), o.str("text"), o.str("status"))
    private fun reviewCase(c: JsonObject): JsonElement {
        val i = c["input"]!!.jsonObject
        return when (c.str("fn")) {
            "proposals" -> {
                val doc = review.parse(i["doc"].toString()).doc!!
                val f = i["findings"]!!.jsonObject.mapValues { (_, v) -> val o = v.jsonObject; FindingRef(o["rev"]!!.jsonPrimitive.int, o.str("cls"), o.str("rule")) }
                JsonArray(review.proposals(doc, f, i["baseRevs"]!!.jsonObject.mapValues { it.value.jsonPrimitive.int }).map(::proposalJson))
            }
            "accept" -> {
                val s = i["state"]!!.jsonObject
                val st = FindingState(s.str("cls"), s.str("rule"), s["rev"]!!.jsonPrimitive.int, s.str("foundAt"), s.strOrNull("repeatOf"), emptyList(), dl.compute(s.str("cls"), "FL", s.str("foundAt")))
                val r = review.accept(st, proposalOf(i["proposal"]!!.jsonObject), i.str("now"))
                buildJsonObject {
                    put("ok", r.ok)
                    put("state", buildJsonObject { put("cls", r.state.cls); put("rule", r.state.rule); put("rev", r.state.rev); put("foundAt", r.state.foundAt); put("repeatOf", js(r.state.repeatOf)); put("escalations", JsonArray(r.state.escalations.map(::escJson))); put("deadlines", deadlinesJson(r.state.deadlines)) })
                    r.reason?.let { put("reason", it) }
                }
            }
            "green" -> buildJsonObject { put("allowed", review.greenTagAllowed(i["history"]!!.jsonArray.map { historyOf(it.jsonObject) }, i["currentClasses"]!!.strings())) }
            else -> review.parse(i.str("raw")).let { r -> buildJsonObject {
                put("ok", r.ok)
                put("doc", r.doc?.let { d -> buildJsonObject { put("kind", d.kind); put("summary", d.summary); put("greenTagAllowed", d.greenTagAllowed?.let { JsonPrimitive(it) } ?: JsonNull)
                    put("items", JsonArray(d.items.map { x -> buildJsonObject { put("findingId", x.findingId); put("action", x.action); put("proposedClass", js(x.proposedClass)); put("proposedRule", js(x.proposedRule)); put("repeatOf", js(x.repeatOf)); put("duplicateOf", js(x.duplicateOf)); put("cite", js(x.cite)); put("reason", x.reason) } })) } } ?: JsonNull)
                put("errors", JsonArray(r.errors.map(::JsonPrimitive)))
            } }
        }
    }

    @Test fun allGoldenVectors() {
        val areas = listOf("guard", "mask", "confidence", "tokens", "budget", "deadlines", "csv", "notice", "parse", "applyGuard", "followUp", "splitNote", "review")
        val failures = ArrayList<String>(); var n = 0
        for (a in areas) for (c in cases(a)) {
            n++
            val got = try { run(a, c) } catch (e: Exception) { JsonPrimitive("EXCEPTION ${e.message}") }
            if (got != c["expected"]) failures.add("$a/${c.str("id")}: got $got\n   want ${c["expected"]}")
        }
        assertTrue("golden failures (${failures.size}/$n):\n" + failures.joinToString("\n"), failures.isEmpty())
        assertTrue(n >= 120)
    }
}
