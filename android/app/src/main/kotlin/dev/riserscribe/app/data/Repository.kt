package dev.riserscribe.app.data

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.json.*
import java.io.File

/** Mirror for live mode (Firestore). Local persistence always runs, so the app works with no signal and no config. */
interface RemoteMirror {
    fun finding(f: FindingRec); fun inspection(i: Inspection); fun job(j: JobRec); fun proposal(p: ProposalRec, inspectionId: String); fun companyRule(r: CompanyRuleRec)
    fun deleteInspection(inspectionId: String, findingIds: List<String>, jobIds: List<String>)
    fun role(role: String)
}

/** Offline-first state: local JSON file + optional Firestore mirror. */
class Repository(private val ctx: Context, private val json: Json = Json { ignoreUnknownKeys = true; encodeDefaults = true }) {
    private val file = File(ctx.filesDir, "riserscribe-state.json")
    private val _state = MutableStateFlow(load())
    val state: StateFlow<AppState> = _state
    var mirror: RemoteMirror? = null

    private fun load(): AppState {
        val s = runCatching { json.decodeFromString(AppState.serializer(), file.readText()) }.getOrNull()
        return if (s == null || s.buildings.isEmpty()) seed() else s
    }

    /** Seed from assets/seed.json (the same invented Building 7 data the emulator imports). */
    fun seed(): AppState {
        val root = Json.parseToJsonElement(ctx.assets.open("seed.json").bufferedReader().readText()).jsonObject["docs"]!!.jsonObject
        val buildings = ArrayList<Building>(); val history = ArrayList<HistoryRec>(); val rules = ArrayList<CompanyRuleRec>()
        for ((path, v) in root) {
            val o = v.jsonObject; val p = path.split("/")
            fun s(k: String) = (o[k] as? JsonPrimitive)?.contentOrNull ?: ""
            when {
                p.size == 4 && p[2] == "buildings" -> buildings.add(Building(p[3], s("alias"), s("systemType"), s("occupancy"), s("sprinklered"), s("jurisdiction"), o["routeOrder"]?.jsonPrimitive?.intOrNull ?: 0))
                p.size == 6 && p[4] == "history" -> history.add(HistoryRec(p[5], p[3], s("inspectionDate"), s("rule"), s("class"), s("component"), s("location"), s("text"), s("status")))
                p.size == 4 && p[2] == "companyRules" -> rules.add(CompanyRuleRec(p[3], s("component"), s("pattern"), s("correctedClass"), s("ruleId"), s("reason"), s("author"), s("createdAt")))
            }
        }
        return AppState(buildings = buildings.sortedBy { it.routeOrder }, history = history, companyRules = rules)
    }

    fun update(fn: (AppState) -> AppState) { _state.update(fn); persist() }
    private fun persist() { runCatching { file.writeText(json.encodeToString(AppState.serializer(), _state.value)) } }
    fun reset() { _state.value = seed().copy(role = _state.value.role, teaserShown = _state.value.teaserShown); persist() }
}
