package dev.riserscribe.core

import kotlinx.serialization.json.*

/** Notices are filled from templates by code; no model writes notice text. */
class Notices(private val spec: Spec) {
    private val slot = Regex("\\{\\{([A-Za-z]+)\\}\\}")
    fun fill(tpl: String, slots: Map<String, String?>): String = slot.replace(tpl) { m -> slots[m.groupValues[1]]?.takeIf { it.isNotEmpty() } ?: "[${m.groupValues[1]}]" }
    fun notice(kind: String, slots: Map<String, String?>): Pair<String, String> {
        val t = spec.notices["templates"]!!.jsonObject[kind]!!.jsonObject
        return fill(t.s("subject"), slots) to fill(t.s("body"), slots)
    }
}
