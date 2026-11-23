package dev.elementcall.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.elementcall.core.RunResult
import dev.elementcall.core.fmt
import dev.elementcall.core.parseCall
import kotlinx.coroutines.delay

/** One element screen on the shared core: live checklist on every keystroke, model call on a pause. The iPhone is the demo device. */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = application as ElementCallApp
        setContent { MaterialTheme(colorScheme = darkColorScheme()) { Surface(Modifier.fillMaxSize()) { ElementScreen(app) } } }
    }
}

@Composable
fun ElementScreen(app: ElementCallApp) {
    val route = app.route.today
    var sid by remember { mutableStateOf(route.firstOrNull()?.id) }
    var eid by remember { mutableStateOf(route.firstOrNull()?.elements?.firstOrNull()?.id) }
    var note by remember { mutableStateOf("") }
    var run by remember { mutableStateOf<Pair<String, RunResult>?>(null) }
    val card = remember(sid, eid) { sid?.let { s -> eid?.let { e -> app.route.cardInput(s, e)?.let { app.engine.caller.cards.compile(app.route.bridges.first { it.id == s }.pack, it) } } } }
    LaunchedEffect(note, card) {
        if (card == null || note.isBlank()) { run = null; return@LaunchedEffect }
        if (!note.endsWith(".") && !note.endsWith("\n")) delay(700)
        run = note to app.engine.run(card, note, app.provider)
    }
    Column(Modifier.padding(16.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("Element Call", fontSize = 24.sp, fontWeight = FontWeight.Bold)
        Text(if (app.live) "Firebase AI Logic (hybrid)" else "Offline demo: fixture or MOCK", fontSize = 12.sp)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { route.forEach { b -> FilterChip(selected = b.id == sid, onClick = { sid = b.id; eid = b.elements.first().id; note = "" }, label = { Text(b.id) }) } }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { route.firstOrNull { it.id == sid }?.elements?.forEach { e -> FilterChip(selected = e.id == eid, onClick = { eid = e.id; note = "" }, label = { Text(e.id) }) } }
        if (card != null) {
            Text("${card.element.id} ${card.element.name}", fontWeight = FontWeight.Bold)
            card.last?.let { Text("Last ${it.year}: CS${it.cs} ${fmt(it.qty)} ${card.element.unit}. ${it.note}", fontSize = 13.sp) }
            OutlinedTextField(note, { note = it }, label = { Text("Field note") }, modifier = Modifier.fillMaxWidth().heightIn(min = 120.dp))
            val current = run?.takeIf { it.first == note }?.second
            val r = app.engine.caller.call(card, note, current?.let { parseCall(it.rawText).call })
            Text("What this call needs", fontSize = 12.sp)
            r.checklist.forEach { c -> Text("${if (c.present) "✓" else if (c.id == r.primary) "!" else "·"} ${c.label}${if (c.present) "" else " (missing)"}") }
            r.cs?.let { Text("CS$it  ${r.defect ?: ""} ${r.defectName ?: ""} ${r.q?.let { q -> fmt(q) + " " + r.unit } ?: ""}", fontSize = 22.sp, fontWeight = FontWeight.Bold) }
            if (r.change.status == "UP") Text(r.change.text)
            current?.inference?.let { Text("Answered by ${it.source} · ${it.modelId} · ${it.latencyMs} ms", fontSize = 12.sp) }
        }
    }
}
