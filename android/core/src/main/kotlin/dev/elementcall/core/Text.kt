package dev.elementcall.core

import kotlinx.serialization.json.*

data class PhraseMatch(val start: Int, val len: Int, val phrase: String)

/** Normalization and tokenization shared by the evidence parser, cues and confidence. */
class Text(spec: Spec) {
    private val pre: List<Pair<String, String>> = spec.evidence["preReplace"]!!.jsonArray.map { val a = it.jsonArray; a[0].jsonPrimitive.content to a[1].jsonPrimitive.content }
    private val negators: Set<String> = spec.evidence.strList("negators").toSet()

    fun preNormalize(s: String): String { var t = s.lowercase(); for ((f, to) in pre) t = t.replace(f, to); return t }
    /** A match is negated if one of the three tokens before it is a negator. */
    fun isNegated(toks: List<String>, start: Int): Boolean = (1..3).any { k -> start - k >= 0 && toks[start - k] in negators }
    fun findPositive(toks: List<String>, phrases: List<String>): List<PhraseMatch> = findPhrases(toks, phrases).filter { !isNegated(toks, it.start) }

    companion object {
        private val SPLIT = Regex("[^a-z0-9']+")
        fun rawTokens(s: String): List<String> = s.split(SPLIT).map { it.trim('\'') }.filter { it.isNotEmpty() }
        /** All occurrences of any phrase, ordered by start, then longer first, then phrase order (stable sort). */
        fun findPhrases(toks: List<String>, phrases: List<String>): List<PhraseMatch> {
            val res = ArrayList<PhraseMatch>()
            for (p in phrases) {
                val pt = rawTokens(p)
                if (pt.isEmpty()) continue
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
    }
}

/** Number to text, at most 4 decimals, no trailing zeros. Identical on every platform. */
fun fmt(v: Double): String {
    val n = Math.round(Math.abs(v) * 10000)
    val sign = if (v < 0 && n > 0) "-" else ""
    val ip = n / 10000; val fp = n % 10000
    if (fp == 0L) return sign + ip
    return sign + ip + "." + fp.toString().padStart(4, '0').trimEnd('0')
}
fun round4(v: Double): Double = Math.round(v * 10000).toDouble() / 10000
