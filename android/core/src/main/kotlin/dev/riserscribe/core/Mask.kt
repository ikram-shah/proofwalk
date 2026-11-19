package dev.riserscribe.core

import kotlinx.serialization.json.*

/** Text that has passed through Mask.run(). Cloud request builders accept only this type (D12). */
@JvmInline value class MaskedText internal constructor(val value: String) {
    companion object { /** Only for app-generated text that holds no secrets. */ fun trusted(s: String) = MaskedText(s) }
}
data class MaskResult(val text: MaskedText, val counts: Map<String, Int>)

class Mask(spec: Spec) {
    private data class Pat(val kind: String, val re: Regex, val group: Int)
    private val pats = spec.mask["patterns"]!!.jsonArray.map {
        val o = it.jsonObject
        val opts = if (o.s("flags").contains("i")) setOf(RegexOption.IGNORE_CASE) else emptySet()
        Pat(o.s("kind"), Regex(o.s("regex"), opts), o["group"]!!.jsonPrimitive.int)
    }

    fun run(input: String): MaskResult {
        var text = input
        val counts = LinkedHashMap<String, Int>()
        for (p in pats) {
            val values = HashMap<String, String>()
            val out = StringBuilder(); var last = 0
            for (m in p.re.findAll(text)) {
                val range = if (p.group > 0) (m.groups[p.group]?.range ?: continue) else m.range
                val secret = text.substring(range.first, range.last + 1)
                val token = values.getOrPut(secret) { val n = (counts[p.kind] ?: 0) + 1; counts[p.kind] = n; "[${p.kind}-$n]" }
                out.append(text, last, range.first).append(token)
                last = range.last + 1
            }
            text = out.append(text.substring(last)).toString()
        }
        return MaskResult(MaskedText(text), counts)
    }
}
