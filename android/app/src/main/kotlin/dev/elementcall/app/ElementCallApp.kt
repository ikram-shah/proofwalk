package dev.elementcall.app

import android.app.Application
import com.google.firebase.FirebaseApp
import dev.elementcall.app.ai.AiConfig
import dev.elementcall.app.ai.FirebaseHybridProvider
import dev.elementcall.core.*
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonPrimitive

/** App-wide objects. Firebase hybrid when configured (google-services.json, HUMAN_TODO), else Fixture replay, else Mock. Always labelled. */
class ElementCallApp : Application() {
    lateinit var engine: Engine; lateinit var route: Route; lateinit var provider: InferenceProvider
    var live = false

    override fun onCreate() {
        super.onCreate()
        val spec = Spec { name -> assets.open("spec/$name").bufferedReader().readText() }
        engine = Engine(spec)
        route = Route(assets.open("seed.json").bufferedReader().readText())
        val rc = spec.rcDefaults
        val cfg = AiConfig(rc["model_routine"]!!.jsonPrimitive.content, rc["model_review"]!!.jsonPrimitive.content, rc["max_output_tokens"]!!.jsonPrimitive.int)
        val mock = MockProvider(engine.caller)
        val fixtures = runCatching { FixtureProvider(FixtureProvider.parse(assets.open("fixtures.json").bufferedReader().readText()), spec.promptVersion, cfg.modelRoutine, cfg.modelReview) }.getOrNull()
        live = BuildConfig.HAS_FIREBASE && BuildConfig.EC_AI_MODE != "mock" && FirebaseApp.getApps(this).isNotEmpty()
        provider = if (live) { AppCheckSetup.install(); FirebaseHybridProvider(cfg) } else object : InferenceProvider by mock {
            override suspend fun call(prompt: String, note: String, mode: InferenceMode) = if (fixtures?.has(prompt) == true) fixtures.call(prompt, note, mode) else mock.call(prompt, note, mode)
        }
    }
}
