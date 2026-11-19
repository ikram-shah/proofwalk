package dev.riserscribe.core

import kotlinx.serialization.json.*

data class GuardSpan(val sentence: Int, val state: String, val subject: String, val trigger: String, val qualifier: String?)
data class GuardResult(val state: String, val spans: List<GuardSpan>)

/** Deterministic three-state impairment guard (D4). The model can never lower its result. */
class Guard(spec: Spec, private val text: Text = Text(spec)) {
    private val g = spec.guard
    private val severity = g["severity"]!!.jsonObject.mapValues { it.value.jsonPrimitive.int }
    private val split = g.s("sentenceSplit")
    private val negators = g.strList("negators")
    private val negSkip = g.strList("negationSkip")
    private val exceptions = g.strList("exceptions")
    private val cats = g.strList("categoryOrder")
    private val subjects = g["subjects"]!!.jsonObject.mapValues { it.value.strings() }
    private val states = g["states"]!!.jsonObject.mapValues { it.value.strings() }
    private val quals = g["qualifiers"]!!.jsonObject.mapValues { it.value.strings() }
    private val nearMiss = g.strList("nearMiss")

    private fun removeExceptions(toks: List<String>): Pair<List<String>, List<String>> {
        var bind = toks; var plain = toks
        while (true) { val m = Text.findPhrases(bind, exceptions).firstOrNull() ?: break; bind = bind.subList(0, m.start) + listOf(EXC) + bind.subList(m.start + m.len, bind.size) }
        while (true) { val m = Text.findPhrases(plain, exceptions).firstOrNull() ?: break; plain = plain.subList(0, m.start) + plain.subList(m.start + m.len, plain.size) }
        return bind to plain
    }

    private fun isNegated(t: List<String>, i: Int): Boolean =
        (i >= 1 && t[i - 1] in negators) ||
        (i >= 2 && t[i - 1] in negSkip && t[i - 2] in negators) ||
        (i >= 2 && t[i - 2] == "no" && t[i - 1] == "longer")

    private data class Subj(val m: PhraseMatch, val cat: String)

    private fun nearest(subs: List<Subj>, st: PhraseMatch): Subj? {
        var best: Subj? = null; var bk = intArrayOf(Int.MAX_VALUE, 1, Int.MAX_VALUE)
        for (s in subs) {
            val before = s.m.start + s.m.len <= st.start
            val after = s.m.start >= st.start + st.len
            if (!before && !after) continue
            val dist = if (before) st.start - (s.m.start + s.m.len) else s.m.start - (st.start + st.len)
            val k = intArrayOf(dist, if (before) 0 else 1, s.m.start)
            if (k[0] < bk[0] || (k[0] == bk[0] && (k[1] < bk[1] || (k[1] == bk[1] && k[2] < bk[2])))) { best = s; bk = k }
        }
        return best
    }

    fun sentence(sentence: String, index: Int): GuardSpan? {
        val (toks, plain) = removeExceptions(text.tokens(sentence))
        val near = Text.findPhrases(toks, nearMiss)
        if (near.isNotEmpty()) {
            val all = Text.findPhrases(toks, cats.flatMap { subjects[it]!! })
            if (all.isNotEmpty()) return GuardSpan(index, "AMBIGUOUS", all[0].phrase, near[0].phrase, null)
        }
        val allSubjects = ArrayList<Subj>()
        for (c in cats) for (m in Text.findPhrases(toks, subjects[c]!!)) allSubjects.add(Subj(m, c))
        if (allSubjects.isEmpty()) return null
        for (m in Text.findPhrases(toks, listOf(EXC))) allSubjects.add(Subj(m, "exception"))
        for (c in cats) {
            for (st in Text.findPhrases(toks, states[c]!!)) {
                if (isNegated(toks, st.start)) continue
                val n = nearest(allSubjects, st) ?: continue
                if (n.cat != c) continue
                val q = Text.findPhrases(plain, quals["generic"]!! + (quals[c] ?: emptyList())).firstOrNull { !isNegated(plain, it.start) }
                return GuardSpan(index, if (q != null) "RESTORED_OR_TEST" else "ACTIVE", n.m.phrase, st.phrase, q?.phrase)
            }
        }
        return null
    }

    fun run(note: String): GuardResult {
        val spans = Text.splitSentences(text.preNormalize(note), split).mapIndexedNotNull { i, s -> sentence(s, i) }
        var state = "NONE"
        for (s in spans) if (severity[s.state]!! > severity[state]!!) state = s.state
        return GuardResult(state, spans)
    }

    fun categoryOf(subject: String): String = subjects.entries.firstOrNull { subject in it.value }?.key ?: "system"

    companion object { const val EXC = "<exc>" }
}
