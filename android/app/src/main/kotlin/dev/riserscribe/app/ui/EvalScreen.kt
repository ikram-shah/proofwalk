package dev.riserscribe.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.riserscribe.app.MainViewModel
import dev.riserscribe.app.RiserApp
import dev.riserscribe.app.data.nowIso
import dev.riserscribe.core.ContextHeader
import dev.riserscribe.core.InferenceMode
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*

/** Hidden Eval screen (tap Version 7 times): runs the bundled 50 notes ONLY_ON_DEVICE, 1.5 s apart, and exports runner-format JSON. */
@Composable fun EvalScreen(vm: MainViewModel, share: (String, String) -> Unit, back: () -> Unit) {
    val app = LocalContext.current.applicationContext as RiserApp
    val scope = rememberCoroutineScope()
    var log by remember { mutableStateOf("Ready. Runs every note ONLY_ON_DEVICE (no cloud). Export goes to eval/results/device/.") }
    var running by remember { mutableStateOf(false) }
    var out by remember { mutableStateOf<String?>(null) }
    Screen("Eval (on-device)", vm, bottom = {
        BigButton(if (running) "Running…" else "Run 50 notes", enabled = !running) {
            running = true
            scope.launch {
                val notes = app.assets.open("eval/notes.jsonl").bufferedReader().readLines().filter { it.isNotBlank() }.map { Json.parseToJsonElement(it).jsonObject }
                val per = ArrayList<JsonObject>(); var model = "unknown"
                for ((i, n) in notes.withIndex()) {
                    val c = n["context"]!!.jsonObject
                    val ctx = ContextHeader(c["systemType"]!!.jsonPrimitive.content, c["occupancyHazard"]!!.jsonPrimitive.content, c["sprinklered"]!!.jsonPrimitive.content)
                    val r = app.capture.run(n["note"]!!.jsonPrimitive.content, ctx, app.provider, mode = InferenceMode.ONLY_ON_DEVICE)
                    r.inference?.let { model = it.modelId }
                    per.add(buildJsonObject {
                        put("id", n["id"]!!); put("origin", n["origin"]!!); put("schemaValid", r.schemaValid); put("latencyMs", r.inference?.latencyMs?.let { JsonPrimitive(it) } ?: JsonNull)
                        put("source", r.inference?.source ?: "NONE"); r.error?.let { put("error", it) }
                        put("predictions", JsonArray(r.findings.map { f -> buildJsonObject { put("comp", f.comp); put("modelClass", f.modelClass?.let { JsonPrimitive(it) } ?: JsonNull); put("finalClass", f.finalClass); put("rule", f.rule); put("label", f.confidence.label); put("ruleVerified", f.confidence.checks["ruleVerified"] == true); put("fromGuard", f.fromGuard) } }))
                    })
                    log = "${i + 1}/${notes.size} ${n["id"]!!.jsonPrimitive.content}: ${r.inference?.source ?: r.error}"
                    delay(1500)
                }
                out = buildJsonObject { put("provider", "device"); put("platform", "android"); put("model", model); put("promptVersion", app.spec.promptVersion); put("rulePackVersion", app.spec.rulePackVersion); put("generatedAt", nowIso()); put("notes", per.size); put("perNote", JsonArray(per)) }.toString()
                running = false; log = "Done. Tap Export."
            }
        }
        out?.let { BigButton("Export results JSON") { share("android-device-eval.json", it) } }
        TextButton(back, Modifier.heightIn(min = RS.minTouch)) { Text("Back") }
    }) { Column(Modifier.verticalScroll(rememberScrollState())) { Text(log, color = RS.text, fontFamily = FontFamily.Monospace, fontSize = 13.sp) } }
}
