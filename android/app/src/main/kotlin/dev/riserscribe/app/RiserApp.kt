package dev.riserscribe.app

import android.app.Application
import dev.riserscribe.app.ai.AiConfig
import dev.riserscribe.app.ai.FirebaseHybridProvider
import dev.riserscribe.app.ai.OfflineProvider
import dev.riserscribe.app.data.Connectivity
import dev.riserscribe.app.data.FirebaseLive
import dev.riserscribe.app.data.Repository
import dev.riserscribe.core.*
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonPrimitive

/** App-wide objects. Provider selection (section 5.3): Firebase when configured and RS_AI_MODE allows, else Fixture, else Mock. */
class RiserApp : Application() {
    lateinit var spec: Spec; lateinit var capture: Capture; lateinit var review: Review; lateinit var repo: Repository
    lateinit var connectivity: Connectivity; lateinit var provider: InferenceProvider; lateinit var offline: OfflineProvider
    var firebase: FirebaseHybridProvider? = null
    var live = false
    lateinit var aiConfig: AiConfig

    override fun onCreate() {
        super.onCreate()
        spec = Spec { name -> assets.open("spec/$name").bufferedReader().readText() }
        capture = Capture(spec); review = Review(spec)
        repo = Repository(this); connectivity = Connectivity(this)
        val rc = spec.rcDefaults
        aiConfig = AiConfig(rc["model_routine"]!!.jsonPrimitive.content, rc["model_review"]!!.jsonPrimitive.content, rc["max_output_tokens"]!!.jsonPrimitive.int)
        val fixtures = runCatching { FixtureProvider(FixtureProvider.parse(assets.open("fixtures.json").bufferedReader().readText()), spec.promptVersion, aiConfig.modelRoutine, aiConfig.modelReview) }.getOrNull()
        offline = OfflineProvider(fixtures, MockProvider(spec))
        live = BuildConfig.HAS_FIREBASE && BuildConfig.RS_AI_MODE != "mock" && FirebaseLive.available(this)
        if (live) {
            FirebaseLive.installAppCheck()
            firebase = FirebaseHybridProvider(aiConfig)
        }
        provider = firebase ?: offline
    }
}
