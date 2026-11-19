package dev.riserscribe.core

object Csv {
    val COLUMNS = listOf("finding_id", "building", "component", "location", "class", "tag", "rule", "cite", "text", "original_note", "label", "guard_state", "owner_due", "ahj_due", "source", "model", "signed_off")
    private val FORMULA = Regex("^[=+\\-@\\t\\r]")
    private val QUOTE = Regex("[\",\\r\\n]")
    /** RFC 4180 field; formula-leading values are prefixed with ' to block CSV injection. */
    fun field(v: String?): String {
        var s = v ?: ""
        if (FORMULA.containsMatchIn(s)) s = "'$s"
        if (QUOTE.containsMatchIn(s)) s = "\"" + s.replace("\"", "\"\"") + "\""
        return s
    }
    fun toCsv(rows: List<Map<String, String>>): String =
        (listOf(COLUMNS.joinToString(",")) + rows.map { r -> COLUMNS.joinToString(",") { field(r[it]) } }).joinToString("\r\n") + "\r\n"
}
