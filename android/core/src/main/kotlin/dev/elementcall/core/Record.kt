package dev.elementcall.core

import kotlinx.serialization.json.*

data class RecordElement(val id: String, val totalQty: Double, val unit: String, val lastCs: Int?)
data class RecordCall(val elementId: String, val cs: Int?, val q: Double?, val changeExplained: Boolean)
data class QueueRow(val status: String, val disagreements: List<String>, val pending: List<String>, val issues: Int) {
    fun json() = obj("status" to js(status), "disagreements" to arr(disagreements.map { js(it) }), "pending" to arr(pending.map { js(it) }), "issues" to jn(issues)) }

/** Deterministic whole-bridge checks and the program manager's queue. */
class Records(private val spec: Spec) {
    fun check(packName: String, elements: List<RecordElement>, calls: List<RecordCall>, record: Map<String, String?>): List<RecordIssue> {
        val p = spec.pack(packName); val out = ArrayList<RecordIssue>()
        for (el in elements) {
            val cs = calls.filter { it.elementId == el.id }
            if (cs.isEmpty()) { out.add(RecordIssue("NOT_INSPECTED", el.id, null, "Element ${el.id} has no call this cycle.")); continue }
            val sum = cs.sumOf { it.q ?: 0.0 }
            if (sum > el.totalQty) out.add(RecordIssue("QUANTITY", el.id, null, "Element ${el.id}: quantities add to ${fmt(sum)} ${el.unit}, element total is ${fmt(el.totalQty)} ${el.unit}."))
            for (c in cs) if (el.lastCs != null && c.cs != null && c.cs > el.lastCs && !c.changeExplained)
                out.add(RecordIssue("UNEXPLAINED_CHANGE", el.id, null, "Element ${el.id} went from ${p.levelName(el.lastCs)} to ${p.levelName(c.cs)} without the change evidence."))
        }
        for (r in p.recordItems) if ((record[r.id] ?: "").isEmpty()) out.add(RecordIssue("RECORD_BLANK", null, r.id, "${r.id} ${r.label} is blank."))
        return out
    }
    fun queueOrder(rows: List<Pair<String, String>>): List<String> {
        val order = spec.enum("queue")
        return rows.withIndex().sortedWith(compareBy<IndexedValue<Pair<String, String>>> { order.indexOf(it.value.second).let { i -> if (i < 0) 99 else i } }.thenBy { it.index }).map { it.value.first }
    }
    companion object {
        fun queueRow(calls: List<Pair<String, String>>, issues: Int): QueueRow {
            val dis = calls.filter { it.second == "DISAGREE" || it.second == "UNSURE" }.map { it.first }
            val pen = calls.filter { it.second == "PENDING" }.map { it.first }
            val status = when { dis.isNotEmpty() -> "DISAGREEMENT"; issues > 0 -> "RECORD_CONFLICT"; pen.isNotEmpty() || calls.isEmpty() -> "PENDING"; else -> "READY" }
            return QueueRow(status, dis, pen, issues)
        }
    }
}
