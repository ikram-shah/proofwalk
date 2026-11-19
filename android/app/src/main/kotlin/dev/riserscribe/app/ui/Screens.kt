package dev.riserscribe.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.riserscribe.app.MainViewModel
import dev.riserscribe.app.classLabel

const val DISCLAIMER = "RiserScribe drafts, never decides. Every entry is reviewed and signed by the licensed technician. Deadlines come from Florida Rule 69A-46.041 in code, not from a model."

@Composable fun Screen(title: String, vm: MainViewModel, onSettings: (() -> Unit)? = null, bottom: @Composable ColumnScope.() -> Unit = {}, content: @Composable ColumnScope.() -> Unit) {
    val online by vm.online.collectAsStateWithLifecycle()
    val s by vm.state.collectAsStateWithLifecycle()
    val ui by vm.ui.collectAsStateWithLifecycle()
    val pending = s.jobs.count { it.status == "QUEUED" }
    Column(Modifier.fillMaxSize().background(RS.bg).systemBarsPadding().imePadding().padding(16.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(title, color = RS.text, fontSize = 24.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            Pill(if (online) "Online" else "Offline", if (online) RS.green else RS.yellow)
            if (pending > 0) { Spacer(Modifier.width(6.dp)); Pill("$pending cloud jobs", RS.blue) }
            if (onSettings != null) { Spacer(Modifier.width(6.dp)); TextButton(onSettings, Modifier.heightIn(min = RS.minTouch).semantics { contentDescription = "Settings" }) { Text("⚙", fontSize = 22.sp, color = RS.text) } }
        }
        ui.message?.let { m -> Spacer(Modifier.height(6.dp)); Row(Modifier.fillMaxWidth().background(RS.surface2, RoundedCornerShape(8.dp)).padding(10.dp)) { Text(m, color = RS.text, modifier = Modifier.weight(1f)); TextButton({ vm.msg(null) }) { Text("OK") } } }
        Spacer(Modifier.height(10.dp))
        Column(Modifier.weight(1f)) { content() }
        bottom()
    }
}

@Composable fun RouteScreen(vm: MainViewModel, open: (String) -> Unit, settings: () -> Unit) {
    val s by vm.state.collectAsStateWithLifecycle()
    Screen("Today's route", vm, settings) {
        LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items(s.buildings) { b ->
                val prior = s.history.count { it.buildingId == b.id && it.status != "corrected" }
                Column(Modifier.fillMaxWidth().heightIn(min = 72.dp).background(RS.surface, RoundedCornerShape(12.dp)).clickable { open(b.id) }.padding(14.dp).semantics { contentDescription = "Open ${b.alias}" }) {
                    Text(b.alias, color = RS.text, fontSize = 19.sp, fontWeight = FontWeight.SemiBold)
                    Text("${b.systemType} · ${b.occupancy.replace('_', ' ')} · ${b.sprinklered} · FL · $prior open from last year", color = RS.muted)
                }
            }
        }
    }
}

@Composable fun BuildingScreen(vm: MainViewModel, buildingId: String, start: (String) -> Unit, back: () -> Unit) {
    val b = vm.building(buildingId) ?: return
    val s by vm.state.collectAsStateWithLifecycle()
    var sys by remember { mutableStateOf(b.systemType) }; var hz by remember { mutableStateOf(b.occupancy) }; var spr by remember { mutableStateOf(b.sprinklered) }
    Screen(b.alias, vm, bottom = { BigButton("Start walk") { start(vm.startInspection(b, sys, hz, spr)) }; TextButton(back, Modifier.heightIn(min = RS.minTouch)) { Text("Back to route") } }) {
        Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("System type", color = RS.muted); Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { listOf("wet", "dry", "preaction").forEach { Chip(it, sys == it) { sys = it } } }
            Text("Occupancy hazard", color = RS.muted); Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { listOf("light", "ordinary_1", "ordinary_2").forEach { Chip(it.replace('_', ' '), hz == it) { hz = it } } }
            Text("Sprinklered", color = RS.muted); Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { listOf("full", "partial").forEach { Chip(it, spr == it) { spr = it } } }
            Text("Scope: sprinklers only (NFPA 25).", color = RS.muted, fontSize = 14.sp)
            Text("Prior-year findings", color = RS.text, fontWeight = FontWeight.SemiBold)
            s.history.filter { it.buildingId == b.id }.forEach { Text("${it.inspectionDate} · ${it.cls} · ${it.rule} · ${it.status}: ${it.text}", color = RS.muted, fontSize = 14.sp) }
        }
    }
}

@Composable fun WalkScreen(vm: MainViewModel, inspectionId: String, review: () -> Unit) {
    val s by vm.state.collectAsStateWithLifecycle()
    val ui by vm.ui.collectAsStateWithLifecycle()
    val haptic = LocalHapticFeedback.current
    var note by remember { mutableStateOf("") }
    var answer by remember { mutableStateOf("") }
    LaunchedEffect(Unit) { vm.warmUp() }
    LaunchedEffect(ui.redAlert, ui.lastProvenance) { if (ui.redAlert) haptic.performHapticFeedback(HapticFeedbackType.LongPress) }
    val fs = s.findings.filter { it.inspectionId == inspectionId }.reversed()
    val cloudOnly = vm.cloudForSession?.collectAsStateWithLifecycle()?.value == true
    Screen("Walk", vm, bottom = {
        Hud(ui.lastProvenance, s.counters.onDevice, s.counters.cloud, s.counters.mock + s.counters.fixture)
        if (cloudOnly) Text("On-device battery quota reached: structuring uses the cloud for this session.", color = RS.yellow, fontSize = 13.sp)
        ui.followUp?.let { fu ->
            Spacer(Modifier.height(8.dp))
            Text(fu.followUp.question, color = RS.text, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            if (fu.followUp.chips.isNotEmpty()) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { fu.followUp.chips.forEach { c -> Chip(c) { vm.answerFollowUp(c) } } }
            else Row(verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(answer, { answer = it }, Modifier.weight(1f), placeholder = { Text("Type or dictate") }, singleLine = true)
                Spacer(Modifier.width(8.dp)); Chip("Send") { vm.answerFollowUp(answer); answer = "" }; Chip("Skip") { vm.dismissFollowUp() }
            }
        }
        Spacer(Modifier.height(8.dp))
        OutlinedTextField(note, { note = it }, Modifier.fillMaxWidth().heightIn(min = 96.dp).semantics { contentDescription = "Field note" }, placeholder = { Text("Type or use keyboard dictation, e.g. main ctrl vlv clsd no tag") }, textStyle = LocalTextStyle.current.copy(fontSize = 18.sp))
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            BigButton(if (ui.busy) "Working…" else "Capture", Modifier.weight(1f), enabled = !ui.busy && note.isNotBlank()) { haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove); vm.capture(inspectionId, note.trim()); note = "" }
            BigButton("Review", Modifier.weight(1f), color = RS.surface2.copy(alpha = 1f).let { RS.muted }) { review() }
        }
    }) {
        LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (fs.isEmpty()) item { Text("No findings yet. Type a note the way you would write it on the clipboard, then tap Capture. Works with no signal.", color = RS.muted) }
            items(fs, key = { it.id }) { f -> FindingCard(f, vm::countdown) { Text("Note: ${f.note}", color = RS.muted, fontSize = 13.sp) } }
        }
    }
}

@Composable fun ReviewScreen(vm: MainViewModel, inspectionId: String, export: () -> Unit, back: () -> Unit) {
    val s by vm.state.collectAsStateWithLifecycle()
    val online by vm.online.collectAsStateWithLifecycle()
    val insp = s.inspections.firstOrNull { it.id == inspectionId } ?: return
    val fs = s.findings.filter { it.inspectionId == inspectionId }
    val jobs = s.jobs.filter { it.inspectionId == inspectionId }
    var ack by remember { mutableStateOf(false) }
    var correcting by remember { mutableStateOf<String?>(null) }
    var showJob by remember { mutableStateOf<String?>(null) }
    Screen("Review", vm, bottom = {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.clickable { ack = !ack }.heightIn(min = RS.minTouch)) {
            Checkbox(ack, { ack = it }); Text(DISCLAIMER, color = RS.muted, fontSize = 13.sp)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            BigButton(if (insp.signedOffAt != null) "Signed" else "Sign off", Modifier.weight(1f), enabled = ack && insp.signedOffAt == null, color = RS.green) { vm.signOff(inspectionId) }
            BigButton("Export", Modifier.weight(1f)) { export() }
        }
        TextButton(back, Modifier.heightIn(min = RS.minTouch)) { Text("Back to walk") }
    }) {
        LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    BigButton("Run close check", Modifier.weight(1f)) { vm.queueCloseCheck(inspectionId) }
                }
                if (!online) Text("Offline: cloud jobs wait in the queue and run when signal returns.", color = RS.yellow, fontSize = 13.sp)
                insp.greenTagAllowed?.let { Text(if (it) "GREEN tag allowed." else "No GREEN tag: a deficiency from a previous inspection remains (69A-46.041(4)(a)).", color = if (it) RS.green else RS.red, fontWeight = FontWeight.SemiBold) }
                insp.closeCheckSummary?.let { Text("Close check: $it", color = RS.muted, fontSize = 14.sp) }
            }
            items(jobs.filter { it.status == "QUEUED" }, key = { "j" + it.id }) { j ->
                Column(Modifier.fillMaxWidth().background(RS.surface2, RoundedCornerShape(10.dp)).padding(12.dp)) {
                    Text(if (j.kind == "CLOSE_CHECK") "Close check (whole report + prior-year history)" else "Second opinion", color = RS.text, fontWeight = FontWeight.SemiBold)
                    Text("Only this masked text leaves the phone. Codes, PINs, phones, emails and long numbers are replaced.", color = RS.muted, fontSize = 13.sp)
                    if (showJob == j.id) Text(j.maskedPayload.substringAfter(if (j.kind == "CLOSE_CHECK") "REPORT (masked):" else "ORIGINAL NOTE (masked):").take(600), color = RS.text, fontFamily = FontFamily.Monospace, fontSize = 12.sp)
                    j.error?.let { Text("Last error: $it", color = RS.red, fontSize = 12.sp) }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Chip(if (showJob == j.id) "Hide excerpt" else "Show masked excerpt") { showJob = if (showJob == j.id) null else j.id }
                        Chip(if (j.approved) "Approved, waiting" else "Approve") { if (!j.approved) vm.approveJob(j.id) }
                    }
                }
            }
            items(fs, key = { it.id }) { f ->
                FindingCard(f, vm::countdown) {
                    Spacer(Modifier.height(6.dp))
                    Text("Original note: ${f.note}", color = RS.muted, fontSize = 13.sp)
                    s.proposals.filter { it.findingId == f.id && it.status == "PENDING" }.forEach { p ->
                        Column(Modifier.fillMaxWidth().background(RS.surface2, RoundedCornerShape(8.dp)).padding(10.dp)) {
                            Text(p.label + if (p.stale) " (stale: finding edited since request)" else "", color = if (p.escalation) RS.red else RS.yellow, fontWeight = FontWeight.SemiBold)
                            Text(listOfNotNull(p.from?.let { "$it → ${p.to}" } ?: p.to, p.reason, p.cite).joinToString(" · "), color = RS.text, fontSize = 14.sp)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                if (!p.adviceOnly && !p.stale) Chip("Accept") { vm.acceptProposal(p.id) }
                                Chip(if (p.adviceOnly) "Dismiss advice" else "Reject") { vm.rejectProposal(p.id) }
                            }
                        }
                    }
                    if (s.role == "senior") Chip("Correct this (company rule)") { correcting = f.id }
                }
            }
        }
    }
    correcting?.let { id -> CorrectDialog(vm, id) { correcting = null } }
}

@Composable fun CorrectDialog(vm: MainViewModel, findingId: String, close: () -> Unit) {
    val f = vm.state.value.findings.firstOrNull { it.id == findingId } ?: return close()
    var rule by remember { mutableStateOf(f.rule) }; var reason by remember { mutableStateOf("") }
    AlertDialog(onDismissRequest = close, confirmButton = { TextButton({ vm.correct(findingId, rule, reason); close() }) { Text("Save company rule") } }, dismissButton = { TextButton(close) { Text("Cancel") } },
        title = { Text("Correct: ${f.text}") },
        text = { Column(Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState())) {
            OutlinedTextField(reason, { reason = it }, label = { Text("Why (shown to the team)") })
            vm.spec.rules.filter { it.component == f.comp || it.cls == f.cls }.forEach { r -> Row(Modifier.fillMaxWidth().clickable { rule = r.id }.heightIn(min = RS.minTouch), verticalAlignment = Alignment.CenterVertically) { RadioButton(rule == r.id, { rule = r.id }); Text("${r.id} · ${r.cls} · ${r.summary}", fontSize = 14.sp) } }
        } })
}

@Composable fun ExportScreen(vm: MainViewModel, inspectionId: String, share: (String, String, List<Pair<String, String>>) -> Unit, back: () -> Unit) {
    val s by vm.state.collectAsStateWithLifecycle()
    val clip = LocalClipboardManager.current
    val csv = remember(s) { vm.csv(inspectionId) }; val summary = remember(s) { vm.summary(inspectionId) }; val notices = remember(s) { vm.noticesFor(inspectionId) }
    Screen("Export", vm, bottom = {
        BigButton("Share closeout pack") { share(csv, summary, notices) }
        Spacer(Modifier.height(6.dp))
        BigButton("Copy all", color = RS.muted) { clip.setText(AnnotatedString(summary + "\n\n" + notices.joinToString("\n\n") { it.first + "\n" + it.second })) }
        TextButton(back, Modifier.heightIn(min = RS.minTouch)) { Text("Back to review") }
    }) {
        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            item { Text(summary, color = RS.text, fontSize = 14.sp) }
            items(s.findings.filter { it.inspectionId == inspectionId }) { f ->
                Row(verticalAlignment = Alignment.CenterVertically) { Text("${classLabel(f.cls)}: ${f.text}", color = RS.muted, modifier = Modifier.weight(1f), fontSize = 14.sp); Chip("Copy") { clip.setText(AnnotatedString(f.text)) } }
            }
            item { Text("Notices are filled from templates by code (${notices.size} drafts).", color = RS.muted, fontSize = 13.sp) }
        }
    }
}

@Composable fun SettingsScreen(vm: MainViewModel, back: () -> Unit, openEval: () -> Unit) {
    val s by vm.state.collectAsStateWithLifecycle()
    val st = vm.onDeviceStatus?.collectAsStateWithLifecycle()?.value
    var taps by remember { mutableIntStateOf(0) }
    Screen("Settings", vm, bottom = { TextButton(back, Modifier.heightIn(min = RS.minTouch)) { Text("Back") } }) {
        Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Demo role", color = RS.muted); Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { listOf("tech", "senior").forEach { r -> Chip(r, s.role == r) { vm.setRole(r) } } }
            Text("Provider: ${vm.providerLabel}", color = RS.text)
            Text("Models (Remote Config): routine ${vm.aiConfig.modelRoutine}, review ${vm.aiConfig.modelReview}, max output ${vm.aiConfig.maxOutputTokens} tokens", color = RS.muted, fontSize = 14.sp)
            Text("On-device model: ${st ?: "not configured (offline build)"}", color = RS.muted, fontSize = 14.sp)
            Text("Prompt ${vm.spec.promptVersion} · rule pack ${vm.spec.rulePackVersion} (draft lines await practitioner review)", color = RS.muted, fontSize = 14.sp)
            Text(DISCLAIMER, color = RS.text, fontSize = 14.sp)
            if (!s.teaserShown) Row(verticalAlignment = Alignment.CenterVertically) { Text("Fire alarm (NFPA 72) next.", color = RS.blue, modifier = Modifier.weight(1f)); TextButton({ vm.teaserSeen() }) { Text("Got it") } }
            BigButton("Demo reset", color = RS.yellow) { vm.demoReset() }
            Text("Version 1.0.0", color = RS.muted, modifier = Modifier.heightIn(min = RS.minTouch).clickable { if (++taps >= 7) { taps = 0; openEval() } }.semantics { contentDescription = "Version" })
        }
    }
}
