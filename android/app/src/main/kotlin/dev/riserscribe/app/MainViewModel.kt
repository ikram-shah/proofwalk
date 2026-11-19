package dev.riserscribe.app

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import dev.riserscribe.app.data.*
import dev.riserscribe.core.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

data class PendingFollowUp(val captureId: String, val inspectionId: String, val note: String, val followUp: FollowUp, val findingId: String)
data class UiFlags(val busy: Boolean = false, val message: String? = null, val lastProvenance: Provenance? = null, val followUp: PendingFollowUp? = null, val redAlert: Boolean = false)

class MainViewModel(app: Application) : AndroidViewModel(app) {
    private val g = app as RiserApp
    val repo = g.repo
    val state: StateFlow<AppState> = repo.state
    val online = g.connectivity.online
    private val _ui = MutableStateFlow(UiFlags())
    val ui: StateFlow<UiFlags> = _ui
    val spec get() = g.spec
    val providerLabel: String get() = when { g.live -> "Firebase AI Logic (hybrid)"; else -> "Offline: fixture or MOCK (no Firebase config)" }
    val aiConfig get() = g.aiConfig
    val onDeviceStatus: StateFlow<String>? get() = g.firebase?.onDeviceStatus
    val cloudForSession get() = g.firebase?.cloudForSession
    private val dl = DeadlineCalc(g.spec)
    private val maskr = Mask(g.spec)
    private val notices = Notices(g.spec)

    init {
        if (g.live) viewModelScope.launch {
            runCatching {
                FirebaseLive.signInAndJoin(state.value.role)
                g.aiConfig = FirebaseLive.remoteConfig(g.spec.rcDefaults)
                repo.mirror = FirestoreMirror()
                g.firebase?.prepare()
            }.onFailure { msg("Live setup: ${it.message}") }
        }
        viewModelScope.launch { online.collect { if (it) runApprovedJobs() } }
    }

    fun msg(m: String?) { _ui.value = _ui.value.copy(message = m) }
    fun warmUp() = viewModelScope.launch { g.firebase?.warmUp() }

    // ---------- inspections ----------
    fun startInspection(b: Building, systemType: String, occupancy: String, sprinklered: String): String {
        val i = Inspection(uuid7(), b.id, systemType, occupancy, sprinklered, nowIso())
        repo.update { it.copy(inspections = it.inspections + i) }; repo.mirror?.inspection(i)
        return i.id
    }
    fun inspection(id: String) = state.value.inspections.firstOrNull { it.id == id }
    fun building(id: String) = state.value.buildings.firstOrNull { it.id == id }
    private fun ctxOf(i: Inspection) = ContextHeader(i.systemType, i.occupancy, i.sprinklered)

    // ---------- capture ----------
    fun capture(inspectionId: String, note: String, techAnswer: TechGuardAnswer? = null, followUpAnswer: String? = null, replaceCapture: String? = null) {
        val insp = inspection(inspectionId) ?: return
        if (note.isBlank()) return
        viewModelScope.launch {
            _ui.value = _ui.value.copy(busy = true, followUp = null)
            val company = state.value.companyRules.map { CompanyRule(it.id, it.component, it.pattern, it.correctedClass, it.ruleId, it.reason) }
            var res = g.capture.run(note, ctxOf(insp), g.provider, company, techAnswer, followUpAnswer)
            val parts = if (res.status == "SPLIT_NOTE") g.capture.prompts.splitNote(note) else listOf(note)
            val results = if (parts.size > 1) parts.map { g.capture.run(it, ctxOf(insp), g.provider, company) } else listOf(res)
            val captureId = replaceCapture ?: uuid7()
            if (replaceCapture != null) {
                val old = state.value.findings.filter { it.captureId == replaceCapture }.map { it.id }.toSet()
                repo.update { s -> s.copy(findings = s.findings.filterNot { it.id in old }, jobs = s.jobs.filterNot { it.findingId in old }, proposals = s.proposals.filterNot { it.findingId in old }) }
            }
            var pending: PendingFollowUp? = null; var red = false; var prov: Provenance? = null
            for (r in results) {
                val p = r.inference?.let { Provenance(it.source, it.modelId, it.latencyMs, it.bytesSent, false, it.providerName) }
                    ?: Provenance("GUARD", "deterministic guard", 0, 0, false, if (r.status == "ERROR") "ERROR: ${r.error}" else "GUARD")
                prov = p
                repo.update { s -> s.copy(counters = s.counters.let { c -> when (p.source) { "ON_DEVICE" -> c.copy(onDevice = c.onDevice + 1); "IN_CLOUD" -> c.copy(cloud = c.cloud + 1); "FIXTURE" -> c.copy(fixture = c.fixture + 1); "MOCK" -> c.copy(mock = c.mock + 1); else -> c } }) }
                val now = nowIso()
                val bld = building(insp.buildingId)
                val recs = r.findings.map { d ->
                    val dd = dl.compute(d.finalClass, bld?.jurisdiction ?: "FL", now)
                    FindingRec(uuid7(), inspectionId, captureId, r.note, d.comp, d.loc, d.finalClass, d.modelClass, d.rule, d.text, d.ask, d.guardState, d.guardRaised, d.fromGuard,
                        d.guardSpan?.let { "${it.subject} ${it.trigger}" }, techAnswer != null, d.confidence.label, d.confidence.checks, 0, p, now, dd.tag,
                        dd.owner?.dueAt, dd.owner?.text, dd.ahj?.dueAt, dd.ahj?.text, dd.cite, createdAt = now)
                }
                repo.update { s -> s.copy(findings = s.findings + recs) }
                recs.forEach { repo.mirror?.finding(it) }
                recs.zip(r.findings).filter { it.second.confidence.secondOpinion }.forEach { (rec, _) -> queueSecondOpinion(rec, insp) }
                if (recs.any { it.cls == "impairment" }) red = true
                if (pending == null) r.followUp?.let { fu -> recs.getOrNull(fu.findingIndex)?.let { pending = PendingFollowUp(captureId, inspectionId, note, fu, it.id) } }
            }
            _ui.value = _ui.value.copy(busy = false, lastProvenance = prov, followUp = pending, redAlert = red)
        }
    }

    /** One follow-up per capture; the answer re-runs the capture as a new single-turn call (D6). */
    fun answerFollowUp(answer: String) {
        val f = _ui.value.followUp ?: return
        _ui.value = _ui.value.copy(followUp = null)
        if (f.followUp.kind == "GUARD_CONFIRM") {
            val t = TechGuardAnswer.entries.first { it.chip == answer }
            capture(f.inspectionId, f.note, techAnswer = t, replaceCapture = f.captureId)
        } else capture(f.inspectionId, f.note, followUpAnswer = answer, replaceCapture = f.captureId)
    }
    fun dismissFollowUp() { _ui.value = _ui.value.copy(followUp = null) }

    private fun mutateFinding(id: String, fn: (FindingRec) -> FindingRec) {
        var updated: FindingRec? = null
        repo.update { s -> s.copy(findings = s.findings.map { if (it.id == id) fn(it).copy(rev = it.rev + 1).also { u -> updated = u } else it }) }
        updated?.let { repo.mirror?.finding(it) }
    }
    fun editText(id: String, text: String) = mutateFinding(id) { it.copy(text = text) }

    // ---------- cloud jobs: masked, approved, then run when online ----------
    private fun reviewFinding(f: FindingRec) = ReviewFinding(f.id, f.comp, f.loc, f.cls, f.rule, f.text, f.note, f.rev, f.guardState)
    private fun companyRules() = state.value.companyRules.map { CompanyRule(it.id, it.component, it.pattern, it.correctedClass, it.ruleId, it.reason) }

    private fun queueSecondOpinion(f: FindingRec, insp: Inspection) {
        val payload = g.review.secondOpinionPayload(reviewFinding(f), g.capture.prompts.contextLine(ctxOf(insp)), companyRules())
        val job = JobRec(uuid7(), insp.id, "SECOND_OPINION", f.id, f.rev, payload.value, createdAt = nowIso())
        repo.update { it.copy(jobs = it.jobs + job) }; repo.mirror?.job(job)
    }

    fun queueCloseCheck(inspectionId: String) {
        val insp = inspection(inspectionId) ?: return
        val fs = state.value.findings.filter { it.inspectionId == inspectionId }
        val hist = state.value.history.filter { it.buildingId == insp.buildingId }.map { HistoryItem(it.id, it.inspectionDate, it.rule, it.cls, it.component, it.location, it.text, it.status) }
        val payload = g.review.closeCheckPayload(fs.map(::reviewFinding), hist, g.capture.prompts.contextLine(ctxOf(insp)), companyRules())
        val job = JobRec(uuid7(), inspectionId, "CLOSE_CHECK", null, 0, payload.value, createdAt = nowIso())
        repo.update { s -> s.copy(jobs = s.jobs.filterNot { it.inspectionId == inspectionId && it.kind == "CLOSE_CHECK" && it.status == "QUEUED" } + job) }; repo.mirror?.job(job)
    }

    fun approveJob(jobId: String) {
        var j: JobRec? = null
        repo.update { s -> s.copy(jobs = s.jobs.map { if (it.id == jobId) it.copy(approved = true).also { u -> j = u } else it }) }
        j?.let { repo.mirror?.job(it) }
        runApprovedJobs()
    }

    fun runApprovedJobs() {
        if (!online.value && g.live) return
        val todo = state.value.jobs.filter { it.approved && it.status == "QUEUED" }
        if (todo.isEmpty()) return
        viewModelScope.launch {
            for (job in todo) {
                setJob(job.id) { it.copy(status = "RUNNING") }
                try {
                    // Re-mask on load: stored payloads were masked before storage; this keeps MaskedText the only input type.
                    val r = g.provider.review(maskr.run(job.maskedPayload).text, if (job.kind == "CLOSE_CHECK") ReviewKind.CLOSE_CHECK else ReviewKind.SECOND_OPINION)
                    _ui.value = _ui.value.copy(lastProvenance = Provenance(r.source, r.modelId, r.latencyMs, r.bytesSent, true, r.providerName))
                    repo.update { s -> s.copy(counters = s.counters.let { c -> if (r.source == "IN_CLOUD") c.copy(cloud = c.cloud + 1) else if (r.source == "MOCK") c.copy(mock = c.mock + 1) else c.copy(fixture = c.fixture + 1) }) }
                    val parsed = g.review.parse(r.json)
                    val doc = parsed.doc ?: throw IllegalStateException("review output invalid: ${parsed.errors.joinToString()}")
                    val fs = state.value.findings.filter { it.inspectionId == job.inspectionId }
                    val refs = fs.associate { it.id to FindingRef(it.rev, it.cls, it.rule) }
                    val base = if (job.findingId != null) mapOf(job.findingId to job.baseRev) else fs.associate { it.id to it.rev }
                    val props = g.review.proposals(doc, refs, base).map { p ->
                        ProposalRec(uuid7(), job.id, p.findingId, p.type, p.from, p.to, p.escalation, p.adviceOnly, p.stale, p.cite, p.reason, p.label, baseRev = base[p.findingId] ?: 0)
                    }
                    repo.update { s -> s.copy(proposals = s.proposals + props) }
                    props.forEach { repo.mirror?.proposal(it, job.inspectionId) }
                    if (job.kind == "CLOSE_CHECK") {
                        val insp = inspection(job.inspectionId)!!
                        val hist = state.value.history.filter { it.buildingId == insp.buildingId }.map { HistoryItem(it.id, it.inspectionDate, it.rule, it.cls, it.component, it.location, it.text, it.status) }
                        val green = g.review.greenTagAllowed(hist, fs.map { it.cls })
                        val ni = insp.copy(greenTagAllowed = green, closeCheckSummary = doc.summary)
                        repo.update { s -> s.copy(inspections = s.inspections.map { if (it.id == ni.id) ni else it }) }; repo.mirror?.inspection(ni)
                    }
                    setJob(job.id) { it.copy(status = "DONE") }
                } catch (e: Exception) {
                    setJob(job.id) { it.copy(status = "QUEUED", error = e.message) }
                    msg("Cloud review failed: ${e.message}")
                }
            }
        }
    }
    private fun setJob(id: String, fn: (JobRec) -> JobRec) {
        var j: JobRec? = null
        repo.update { s -> s.copy(jobs = s.jobs.map { if (it.id == id) fn(it).also { u -> j = u } else it }) }
        j?.let { repo.mirror?.job(it) }
    }

    /** Tech accepts a proposal. Stale and advice-only proposals are refused; the clock never resets. */
    fun acceptProposal(pid: String) {
        val p = state.value.proposals.firstOrNull { it.id == pid } ?: return
        val f = state.value.findings.firstOrNull { it.id == p.findingId } ?: return
        val stale = p.stale || f.rev != p.baseRev
        val existing = Deadlines(true, f.cls, f.tag, f.ownerDue?.let { Notice(it, f.ownerText ?: "") }, f.ahjDue?.let { Notice(it, f.ahjText ?: "", "REQUIRED_IF_UNCORRECTED") }, f.cite)
        val st = FindingState(f.cls, f.rule, f.rev, f.foundAt, f.repeatOf, f.escalations.map { Escalation(it.from, it.to, it.at, it.by) }, existing)
        val r = g.review.accept(st, Proposal(p.findingId, p.type, p.from, p.to, p.escalation, p.adviceOnly, stale, p.cite, p.reason, p.label), nowIso())
        if (!r.ok) { setProposal(pid, if (stale) "STALE" else "REJECTED"); msg(r.reason); return }
        val s = r.state
        var updated: FindingRec? = null
        repo.update { a -> a.copy(findings = a.findings.map { if (it.id == f.id) it.copy(cls = s.cls, rule = s.rule, rev = s.rev, repeatOf = s.repeatOf, tag = s.deadlines.tag,
            ownerDue = s.deadlines.owner?.dueAt, ownerText = s.deadlines.owner?.text, ahjDue = s.deadlines.ahj?.dueAt, ahjText = s.deadlines.ahj?.text, cite = s.deadlines.cite ?: it.cite,
            escalations = s.escalations.map { e -> EscRec(e.from, e.to, e.at, e.by) }).also { u -> updated = u } else it }) }
        updated?.let { repo.mirror?.finding(it) }
        setProposal(pid, "ACCEPTED")
    }
    fun rejectProposal(pid: String) = setProposal(pid, "REJECTED")
    private fun setProposal(pid: String, status: String) {
        var u: ProposalRec? = null
        repo.update { s -> s.copy(proposals = s.proposals.map { if (it.id == pid) it.copy(status = status).also { x -> u = x } else it }) }
        u?.let { pr -> state.value.findings.firstOrNull { it.id == pr.findingId }?.let { repo.mirror?.proposal(pr, it.inspectionId) } }
    }

    // ---------- company rules (senior corrections, D7) ----------
    fun correct(findingId: String, ruleId: String, reason: String) {
        val f = state.value.findings.firstOrNull { it.id == findingId } ?: return
        val rule = g.spec.rule(ruleId) ?: return
        if (state.value.role != "senior") { msg("Only a senior can set company rules."); return }
        // A correction may not lower a guard impairment the tech has not confirmed as restored.
        val cls = if (f.guardState == "ACTIVE" && SEVERITY[rule.cls]!! < SEVERITY["impairment"]!!) "impairment" else rule.cls
        mutateFinding(findingId) { it.copy(rule = rule.id, cls = cls, comp = rule.component) }
        val words = f.note.split(Regex("\\s+")).take(8).joinToString(" ")
        val cr = CompanyRuleRec(uuid7(), rule.component, maskr.run(words).text.value, rule.cls, rule.id, reason.ifBlank { "Senior correction" }, "senior", nowIso())
        repo.update { it.copy(companyRules = it.companyRules + cr) }; repo.mirror?.companyRule(cr)
        msg("Company rule saved. Next capture uses it, offline too.")
    }

    // ---------- sign-off, export, settings ----------
    fun signOff(inspectionId: String) {
        val i = inspection(inspectionId) ?: return
        val ni = i.copy(status = "SIGNED", signedOffAt = nowIso())
        repo.update { s -> s.copy(inspections = s.inspections.map { if (it.id == ni.id) ni else it }) }; repo.mirror?.inspection(ni)
    }
    fun csv(inspectionId: String): String {
        val i = inspection(inspectionId) ?: return ""
        val b = building(i.buildingId)
        return Csv.toCsv(state.value.findings.filter { it.inspectionId == inspectionId }.map { f ->
            mapOf("finding_id" to f.id, "building" to (b?.alias ?: ""), "component" to f.comp, "location" to f.loc, "class" to f.cls, "tag" to f.tag, "rule" to f.rule,
                "cite" to (f.cite ?: ""), "text" to f.text, "original_note" to f.note, "label" to f.label, "guard_state" to f.guardState, "owner_due" to (f.ownerDue ?: ""),
                "ahj_due" to (f.ahjDue ?: ""), "source" to f.provenance.source, "model" to f.provenance.model, "signed_off" to if (i.signedOffAt != null) "yes" else "no")
        })
    }
    fun summary(inspectionId: String): String {
        val i = inspection(inspectionId) ?: return ""
        val b = building(i.buildingId)
        val fs = state.value.findings.filter { it.inspectionId == inspectionId }
        return buildString {
            appendLine("RiserScribe closeout: ${b?.alias}"); appendLine("Inspection started ${i.startedAt}; signed off ${i.signedOffAt ?: "not yet"}")
            appendLine("Context: ${g.capture.prompts.contextLine(ctxOf(i))}")
            i.greenTagAllowed?.let { appendLine(if (it) "GREEN tag allowed." else "No GREEN tag: deficiencies remain (69A-46.041(4)(a)).") }
            fs.forEach { appendLine("- [${it.cls.uppercase()} / ${it.tag}] ${it.text} (${it.loc.ifBlank { "location n/a" }}; ${it.rule}${it.repeatOf?.let { r -> "; repeat of $r" } ?: ""})") }
            appendLine(); appendLine("Drafted by RiserScribe; reviewed and signed by the licensed technician.")
        }
    }
    fun noticesFor(inspectionId: String): List<Pair<String, String>> {
        val i = inspection(inspectionId) ?: return emptyList()
        val b = building(i.buildingId)
        return state.value.findings.filter { it.inspectionId == inspectionId && it.cls != "observation" }.flatMap { f ->
            val slots = mapOf("buildingAlias" to b?.alias, "inspectionDate" to i.startedAt.take(10), "findingText" to f.text, "classLabel" to classLabel(f.cls), "tag" to f.tag,
                "ownerDue" to f.ownerDue, "ahjDue" to f.ahjDue, "cite" to (f.cite ?: ""), "ruleId" to f.rule, "contractorName" to "Demo Fire Protection")
            listOf(notices.notice("owner", slots), notices.notice("ahj", slots))
        }
    }
    fun setRole(role: String) { repo.update { it.copy(role = role) }; repo.mirror?.role(role) }
    fun teaserSeen() = repo.update { it.copy(teaserShown = true) }
    fun demoReset() {
        state.value.inspections.forEach { i -> repo.mirror?.deleteInspection(i.id, state.value.findings.filter { it.inspectionId == i.id }.map { it.id }, state.value.jobs.filter { it.inspectionId == i.id }.map { it.id }) }
        repo.reset(); _ui.value = UiFlags()
    }
    fun countdown(due: String) = dl.countdown(due, nowIso())
}

fun classLabel(c: String) = when (c) { "impairment" -> "Impairment"; "critical" -> "Critical deficiency"; "noncritical" -> "Noncritical deficiency"; else -> "Observation" }
