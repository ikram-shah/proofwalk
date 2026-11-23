package dev.elementcall.core

import kotlinx.serialization.json.*

data class BudgetResult(val status: String, val total: Int, val card: Int, val steps: List<String>) { fun json() = obj("status" to js(status), "total" to jn(total), "card" to jn(card), "steps" to arr(steps.map { js(it) })) }
data class BuiltCallPrompt(val text: String, val card: Card, val budget: BudgetResult, val promptVersion: String)

/** Token budget and the on-device call prompt (budget.json). */
class Prompts(private val caller: Caller) {
    private val spec = caller.spec
    private val b = spec.budget
    private val bytesPerToken = b.int("bytesPerToken"); private val contextWindow = b.int("contextWindow"); private val outputTokens = b.int("outputTokens"); private val schemaOverhead = b.int("schemaOverhead")
    private val caps = b["caps"]!!.jsonObject
    private val capSystem = caps.int("system"); private val capCard = caps.int("card"); private val capNote = caps.int("note")

    /** Conservative token estimate: ceil(UTF-8 bytes / 3). */
    fun estimate(s: String): Int = (s.toByteArray(Charsets.UTF_8).size + bytesPerToken - 1) / bytesPerToken
    private fun total(system: Int, card: Int, note: Int) = system + card + note + schemaOverhead + outputTokens
    private fun over(system: Int, card: Int, note: Int) = card > capCard || total(system, card, note) > contextWindow

    fun compactDefects(card: Card, note: String): Card {
        val p = spec.pack(card.pack); val ev = caller.parser.parse(note); val ids = card.defects.map { it.id }
        val hit = caller.matchDefects(p, ids, ev.tokens).map { it.id }.toMutableSet()
        for (id in ids) { val d = p.defect(id); if (d != null && caller.text.findPositive(ev.tokens, d.cues.map { it.phrase }).isNotEmpty()) hit.add(id) }
        return if (hit.isEmpty()) card else card.copy(defects = card.defects.filter { it.id in hit })
    }
    fun compactCells(card: Card, note: String): Card {
        val p = spec.pack(card.pack); val ev = caller.parser.parse(note)
        return card.copy(defects = card.defects.map { cd ->
            val d = p.defect(cd.id)!!
            val m = maxOf(caller.measuredCs(p, d, ev.measurements)?.cs ?: 0, caller.cueCs(p, d, ev.tokens)?.cs ?: 0); val t = if (m == 0) 2 else m
            cd.copy(cells = cd.cells.filterKeys { Math.abs((it.toIntOrNull() ?: 0) - t) <= 1 })
        })
    }
    private fun fill(card: Card, note: String) = spec.callTemplate.replaceFirst("{{CARD}}", caller.cards.text(card)).replaceFirst("{{NOTE}}", note)

    fun build(card0: Card, note: String): BuiltCallPrompt {
        val system = estimate(spec.callTemplate.replaceFirst("{{CARD}}", "").replaceFirst("{{NOTE}}", ""))
        val noteT = estimate(note); val steps = ArrayList<String>(); var card = card0
        fun res(status: String): BuiltCallPrompt { val c = estimate(caller.cards.text(card)); return BuiltCallPrompt(if (status == "OK") fill(card, note) else "", card, BudgetResult(status, total(system, c, noteT), c, steps), spec.promptVersion) }
        if (system > capSystem) return res("CONFIG_ERROR")
        if (noteT > capNote) return res("NOTE_TOO_LONG")
        if (over(system, estimate(caller.cards.text(card)), noteT)) { card = compactDefects(card, note); steps.add("defects") }
        if (over(system, estimate(caller.cards.text(card)), noteT)) { card = compactCells(card, note); steps.add("cells") }
        if (over(system, estimate(caller.cards.text(card)), noteT)) return res("CONFIG_ERROR")
        return res("OK")
    }
}
