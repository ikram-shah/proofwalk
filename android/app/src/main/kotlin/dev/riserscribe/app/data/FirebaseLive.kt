package dev.riserscribe.app.data

import android.content.Context
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.auth
import com.google.firebase.firestore.SetOptions
import com.google.firebase.firestore.firestore
import com.google.firebase.remoteconfig.remoteConfig
import dev.riserscribe.app.AppCheckSetup
import dev.riserscribe.app.ai.AiConfig
import kotlinx.coroutines.tasks.await
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonPrimitive

const val ORG = "demo-org"

/** Live mode only (google-services.json present): App Check, anonymous auth, Remote Config, Firestore. */
object FirebaseLive {
    fun available(ctx: Context): Boolean = FirebaseApp.getApps(ctx).isNotEmpty()

    /** Must run before any Firebase product is used: App Check provider is installed first. */
    fun installAppCheck() = AppCheckSetup.install()

    suspend fun signInAndJoin(role: String): String {
        val user = Firebase.auth.currentUser ?: Firebase.auth.signInAnonymously().await().user!!
        val member = Firebase.firestore.document("orgs/$ORG/members/${user.uid}")
        if (!member.get().await().exists()) member.set(mapOf("role" to role, "joinedAt" to System.currentTimeMillis())).await()
        return user.uid
    }

    /** Remote Config carries prompt version, model names, rule-pack version and flags only (D7). */
    suspend fun remoteConfig(defaults: JsonObject): AiConfig {
        val rc = Firebase.remoteConfig
        rc.setDefaultsAsync(defaults.mapValues { it.value.jsonPrimitive.content }).await()
        runCatching { rc.fetchAndActivate().await() }
        return AiConfig(rc.getString("model_routine"), rc.getString("model_review"), rc.getLong("max_output_tokens").toInt())
    }
}

/** Writes every local change to Firestore. Offline persistence queues writes with no signal. */
class FirestoreMirror(private val json: Json = Json { encodeDefaults = true }) : RemoteMirror {
    private val db = Firebase.firestore
    private fun org(p: String) = db.document("orgs/$ORG/$p")
    private inline fun <reified T> map(v: T): Map<String, Any?> = toMap(json.encodeToJsonElement(kotlinx.serialization.serializer<T>(), v) as JsonObject)
    private fun toMap(o: JsonObject): Map<String, Any?> = o.mapValues { (_, v) -> unwrap(v) }
    private fun unwrap(v: kotlinx.serialization.json.JsonElement): Any? = when (v) {
        is JsonObject -> toMap(v)
        is kotlinx.serialization.json.JsonArray -> v.map { unwrap(it) }
        is kotlinx.serialization.json.JsonNull -> null
        is kotlinx.serialization.json.JsonPrimitive -> if (v.isString) v.content else v.content.toLongOrNull() ?: v.content.toDoubleOrNull() ?: v.content.toBooleanStrictOrNull()
    }
    override fun inspection(i: Inspection) { org("inspections/${i.id}").set(map(i), SetOptions.merge()) }
    override fun finding(f: FindingRec) { org("inspections/${f.inspectionId}/findings/${f.id}").set(map(f)) }
    override fun job(j: JobRec) { org("inspections/${j.inspectionId}/jobs/${j.id}").set(map(j)) }
    override fun proposal(p: ProposalRec, inspectionId: String) { org("inspections/$inspectionId/findings/${p.findingId}/proposals/${p.id}").set(map(p)) }
    override fun companyRule(r: CompanyRuleRec) { org("companyRules/${r.id}").set(map(r)) }
    override fun deleteInspection(inspectionId: String, findingIds: List<String>, jobIds: List<String>) {
        findingIds.forEach { org("inspections/$inspectionId/findings/$it").delete() }
        jobIds.forEach { org("inspections/$inspectionId/jobs/$it").delete() }
        org("inspections/$inspectionId").delete()
    }
    override fun role(role: String) {
        com.google.firebase.auth.FirebaseAuth.getInstance().currentUser?.uid?.let { org("members/$it").update("role", role) }
    }
}
