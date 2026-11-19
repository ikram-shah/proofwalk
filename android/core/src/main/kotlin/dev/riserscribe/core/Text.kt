package dev.riserscribe.core

import kotlinx.serialization.json.*

data class PhraseMatch(val start: Int, val len: Int, val phrase: String)

class Text(private val spec: Spec) {
    private val pre: List<Pair<String, String>> = spec.guard["preReplace"]!!.jsonArray.map { val a = it.jsonArray; a[0].jsonPrimitive.content to a[1].jsonPrimitive.content }
    private val tokenMap: Map<String, String> = spec.guard["tokenMap"]!!.jsonObject.mapValues { it.value.jsonPrimitive.content }

    fun preNormalize(s: String): String { var t = s.lowercase(); for ((f, to) in pre) t = t.replace(f, to); return t }
    fun tokens(s: String): List<String> = rawTokens(s).flatMap { t -> tokenMap[t]?.split(" ") ?: listOf(t) }

    companion object {
        private val SPLIT = Regex("[^a-z0-9']+")
        fun rawTokens(s: String): List<String> = s.split(SPLIT).map { it.trim('\'') }.filter { it.isNotEmpty() }
        fun findPhrases(toks: List<String>, phrases: List<String>): List<PhraseMatch> {
            val res = ArrayList<PhraseMatch>()
            for (p in phrases) {
                val pt = p.split(" ")
                var i = 0
                while (i + pt.size <= toks.size) {
                    var ok = true
                    for (j in pt.indices) if (toks[i + j] != pt[j]) { ok = false; break }
                    if (ok) res.add(PhraseMatch(i, pt.size, p))
                    i++
                }
            }
            return res.sortedWith(compareBy<PhraseMatch> { it.start }.thenByDescending { it.len })
        }
        fun splitSentences(s: String, chars: String): List<String> {
            val out = ArrayList<String>(); val cur = StringBuilder()
            for (ch in s) { if (chars.indexOf(ch) >= 0) { out.add(cur.toString()); cur.clear() } else cur.append(ch) }
            out.add(cur.toString()); return out
        }
    }
}
