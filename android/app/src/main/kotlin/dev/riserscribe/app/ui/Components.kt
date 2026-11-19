package dev.riserscribe.app.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.riserscribe.app.data.FindingRec
import dev.riserscribe.app.data.Provenance
import kotlinx.coroutines.delay

@Composable fun BigButton(text: String, modifier: Modifier = Modifier, enabled: Boolean = true, color: Color = RS.blue, onClick: () -> Unit) =
    Button(onClick, modifier.heightIn(min = RS.minTouch).fillMaxWidth().semantics { contentDescription = text }, enabled = enabled,
        colors = ButtonDefaults.buttonColors(containerColor = color, contentColor = Color.Black), shape = RoundedCornerShape(10.dp)) {
        Text(text, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
    }

@Composable fun Chip(text: String, selected: Boolean = false, onClick: () -> Unit) =
    OutlinedButton(onClick, Modifier.heightIn(min = RS.minTouch).semantics { contentDescription = text }, shape = RoundedCornerShape(10.dp),
        border = BorderStroke(2.dp, if (selected) RS.blue else RS.outline),
        colors = ButtonDefaults.outlinedButtonColors(containerColor = if (selected) RS.blue.copy(alpha = .18f) else Color.Transparent, contentColor = RS.text)) {
        Text(text, fontSize = 17.sp)
    }

@Composable fun Pill(text: String, color: Color) = Text(text, Modifier.background(color.copy(alpha = .18f), RoundedCornerShape(6.dp)).border(1.dp, color, RoundedCornerShape(6.dp)).padding(horizontal = 8.dp, vertical = 3.dp), color = color, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)

/** Provenance HUD: values come from the SDK response (D8). MOCK/FIXTURE are always labelled. */
@Composable fun Hud(p: Provenance?, onDevice: Int, cloud: Int, mock: Int) {
    Row(Modifier.fillMaxWidth().background(RS.surface2, RoundedCornerShape(8.dp)).padding(10.dp).semantics { contentDescription = "Provenance" }, verticalAlignment = Alignment.CenterVertically) {
        val src = p?.source ?: "—"
        val c = when (src) { "ON_DEVICE" -> RS.green; "IN_CLOUD" -> RS.blue; "MOCK", "FIXTURE" -> RS.yellow; else -> RS.muted }
        Pill(if (src == "MOCK") "MOCK (not a model)" else src, c)
        Spacer(Modifier.width(8.dp))
        Text(p?.let { "${it.model} · ${it.latencyMs} ms · ${it.bytesSent} B sent${if (it.masked) " · masked" else ""}" } ?: "no call yet", color = RS.muted, fontSize = 13.sp, fontFamily = FontFamily.Monospace, modifier = Modifier.weight(1f))
        Text("dev $onDevice · cloud $cloud${if (mock > 0) " · mock $mock" else ""}", color = RS.muted, fontSize = 12.sp)
    }
}

@Composable fun ImpairmentClock(due: String, countdown: (String) -> String) {
    var t by remember { mutableStateOf(countdown(due)) }
    LaunchedEffect(due) { while (true) { t = countdown(due); delay(1000) } }
    Text("AHJ notification deadline if uncorrected: $t. Notify owner immediately.", color = RS.red, fontWeight = FontWeight.Bold, fontSize = 15.sp, fontFamily = FontFamily.Monospace)
}

@Composable fun FindingCard(f: FindingRec, countdown: (String) -> String, extra: @Composable ColumnScope.() -> Unit = {}) {
    val red = f.cls == "impairment"
    val amb = f.guardState == "AMBIGUOUS" && !f.techConfirmed
    Column(Modifier.fillMaxWidth().background(RS.surface, RoundedCornerShape(12.dp))
        .border(if (red || amb) 3.dp else 1.dp, if (red || amb) RS.red else RS.outline, RoundedCornerShape(12.dp)).padding(14.dp)
        .semantics { contentDescription = "${f.cls} finding: ${f.text}" }) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Pill(f.cls.uppercase(), classColor(f.cls)); Spacer(Modifier.width(6.dp)); Pill(labelText(f.label), labelColor(f.label))
            if (f.tag != "NONE") { Spacer(Modifier.width(6.dp)); Pill("${f.tag} tag", if (f.tag == "RED") RS.red else RS.yellow) }
            Spacer(Modifier.weight(1f)); Text(f.rule, color = RS.muted, fontSize = 13.sp, fontFamily = FontFamily.Monospace)
        }
        Spacer(Modifier.height(8.dp))
        Text(f.text, color = RS.text, fontSize = 18.sp)
        if (f.loc.isNotBlank()) Text(f.loc, color = RS.muted, fontSize = 14.sp)
        if (amb) Text("Valve position unclear: treated as an impairment until you confirm.", color = RS.red, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        if (f.guardRaised && f.modelClass != null && f.modelClass != f.cls) Text("Guard raised this from ${f.modelClass} (matched: ${f.guardTrigger}). The model cannot lower it.", color = RS.red, fontSize = 13.sp)
        if (f.fromGuard) Text("Added by the safety guard (matched: ${f.guardTrigger}).", color = RS.red, fontSize = 13.sp)
        if (red && f.ahjDue != null) ImpairmentClock(f.ahjDue, countdown)
        f.escalations.forEach { Text("Escalated by cloud review: ${it.from} → ${it.to}. Clock kept from first finding.", color = RS.yellow, fontSize = 13.sp) }
        f.repeatOf?.let { Text("Repeat from prior inspection ($it).", color = RS.yellow, fontSize = 13.sp) }
        extra()
    }
}
