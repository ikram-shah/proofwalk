import Foundation
import Network
import RiserCore
import SwiftUI

struct PendingFollowUp { let captureId, inspectionId, note: String; let followUp: FollowUp; let findingId: String }

/// App logic for the loop Route → Building → Walk → Review → Export. Mirrors android MainViewModel.
@MainActor final class AppModel: ObservableObject {
    @Published var state = AppState()
    @Published var online = false
    @Published var busy = false
    @Published var message: String?
    @Published var lastProvenance: Provenance?
    @Published var followUp: PendingFollowUp?
    @Published var redAlert = false

    let spec: Spec; let capture: Capture; let review: Review; let maskr: Mask; let dl: DeadlineCalc; let notices: Notices
    var provider: InferenceProvider
    let firebase: FirebaseHybridProvider?
    var mirror: FirestoreMirror?
    private let monitor = NWPathMonitor()
    private let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("riserscribe-state.json")
    var live: Bool { firebase != nil }
    var providerLabel: String { live ? "Firebase AI Logic (hybrid)" : "Offline: fixture or MOCK (no Firebase config)" }

    init(firebase: FirebaseHybridProvider?) {
        spec = try! Spec { name in try String(contentsOf: Bundle.main.url(forResource: "spec/" + name, withExtension: nil)!, encoding: .utf8) }
        capture = Capture(spec); review = Review(spec); maskr = Mask(spec); dl = DeadlineCalc(spec); notices = Notices(spec)
        let fixtures = (Bundle.main.url(forResource: "fixtures", withExtension: "json")).flatMap { try? String(contentsOf: $0, encoding: .utf8) }.map {
            FixtureProvider(FixtureProvider.parse($0), promptVersion: spec.promptVersion, routineModel: spec.rcDefaults["model_routine"]!.str!, reviewModel: spec.rcDefaults["model_review"]!.str!) }
        self.firebase = firebase
        provider = firebase ?? OfflineProvider(fixtures: fixtures, mock: MockProvider(spec))
        state = load()
        monitor.pathUpdateHandler = { [weak self] p in Task { @MainActor in self?.online = p.status == .satisfied; if p.status == .satisfied { self?.runApprovedJobs() } } }
        monitor.start(queue: DispatchQueue(label: "net"))
    }

    // MARK: persistence and seed
    func load() -> AppState {
        if let d = try? Data(contentsOf: file), let s = try? JSONDecoder().decode(AppState.self, from: d), !s.buildings.isEmpty { return s }
        return seed()
    }
    func seed() -> AppState {
        let txt = try! String(contentsOf: Bundle.main.url(forResource: "seed", withExtension: "json")!, encoding: .utf8)
        var s = AppState()
        for (path, o) in try! JSON.parse(txt)["docs"]!.obj! {
            let p = path.components(separatedBy: "/"); func v(_ k: String) -> String { o[k]?.str ?? "" }
            if p.count == 4 && p[2] == "buildings" { s.buildings.append(Building(id: p[3], alias: v("alias"), systemType: v("systemType"), occupancy: v("occupancy"), sprinklered: v("sprinklered"), jurisdiction: v("jurisdiction"), routeOrder: o["routeOrder"]?.int ?? 0)) }
            if p.count == 6 && p[4] == "history" { s.history.append(HistoryRec(id: p[5], buildingId: p[3], inspectionDate: v("inspectionDate"), rule: v("rule"), cls: v("class"), component: v("component"), location: v("location"), text: v("text"), status: v("status"))) }
            if p.count == 4 && p[2] == "companyRules" { s.companyRules.append(CompanyRuleRec(id: p[3], component: v("component"), pattern: v("pattern"), correctedClass: v("correctedClass"), ruleId: v("ruleId"), reason: v("reason"), author: v("author"), createdAt: v("createdAt"))) }
        }
        s.buildings.sort { $0.routeOrder < $1.routeOrder }
        return s
    }
    func update(_ fn: (inout AppState) -> Void) { fn(&state); if let d = try? JSONEncoder().encode(state) { try? d.write(to: file) } }

    // MARK: inspections and capture
    func building(_ id: String) -> Building? { state.buildings.first { $0.id == id } }
    func inspection(_ id: String) -> Inspection? { state.inspections.first { $0.id == id } }
    func ctx(_ i: Inspection) -> ContextHeader { ContextHeader(i.systemType, i.occupancy, i.sprinklered) }
    func startInspection(_ b: Building, _ sys: String, _ hz: String, _ spr: String) -> String {
        let i = Inspection(id: uuid7(), buildingId: b.id, systemType: sys, occupancy: hz, sprinklered: spr, startedAt: nowIso())
        update { $0.inspections.append(i) }; mirror?.inspection(i); return i.id
    }
    var companyRules: [CompanyRule] { state.companyRules.map { CompanyRule(id: $0.id, component: $0.component, pattern: $0.pattern, correctedClass: $0.correctedClass, ruleId: $0.ruleId, reason: $0.reason) } }

    func captureNote(_ inspectionId: String, _ note: String, techAnswer: TechGuardAnswer? = nil, followUpAnswer: String? = nil, replace: String? = nil) {
        guard let insp = inspection(inspectionId), !note.trimmingCharacters(in: .whitespaces).isEmpty else { return }
        busy = true; followUp = nil
        Task {
            let first = await capture.run(note, ctx(insp), provider: provider, company: companyRules, techAnswer: techAnswer, followUpAnswer: followUpAnswer)
            var results = [first]
            if first.status == "SPLIT_NOTE" { results = []; for part in capture.prompts.splitNote(note) { results.append(await capture.run(part, ctx(insp), provider: provider, company: companyRules)) } }
            let captureId = replace ?? uuid7()
            if let r = replace { let old = Set(state.findings.filter { $0.captureId == r }.map { $0.id }); update { s in s.findings.removeAll { old.contains($0.id) }; s.jobs.removeAll { old.contains($0.findingId ?? "") }; s.proposals.removeAll { old.contains($0.findingId) } } }
            var pending: PendingFollowUp?; var red = false
            for r in results {
                let p = r.inference.map { Provenance(source: $0.source, model: $0.modelId, latencyMs: $0.latencyMs, bytesSent: $0.bytesSent, masked: false, provider: $0.providerName) }
                    ?? Provenance(source: "GUARD", model: "deterministic guard", latencyMs: 0, bytesSent: 0, masked: false, provider: r.status == "ERROR" ? "ERROR: \(r.error ?? "")" : "GUARD")
                lastProvenance = p
                update { s in switch p.source { case "ON_DEVICE": s.counters.onDevice += 1; case "IN_CLOUD": s.counters.cloud += 1; case "FIXTURE": s.counters.fixture += 1; case "MOCK": s.counters.mock += 1; default: break } }
                let now = nowIso(); let j = building(insp.buildingId)?.jurisdiction ?? "FL"
                let recs: [FindingRec] = r.findings.map { d in
                    let dd = dl.compute(d.finalClass, j, now)
                    return FindingRec(id: uuid7(), inspectionId: inspectionId, captureId: captureId, note: r.note, comp: d.comp, loc: d.loc, cls: d.finalClass, modelClass: d.modelClass, rule: d.rule, text: d.text, ask: d.ask,
                        guardState: d.guardState, guardRaised: d.guardRaised, fromGuard: d.fromGuard, guardTrigger: d.guardSpan.map { "\($0.subject) \($0.trigger)" }, techConfirmed: techAnswer != nil,
                        label: d.confidence.label, checks: Dictionary(d.confidence.checks.map { ($0.0, $0.1) }, uniquingKeysWith: { a, _ in a }), rev: 0, provenance: p, foundAt: now, tag: dd.tag,
                        ownerDue: dd.owner?.dueAt, ownerText: dd.owner?.text, ahjDue: dd.ahj?.dueAt, ahjText: dd.ahj?.text, cite: dd.cite, repeatOf: nil, escalations: [], createdAt: now)
                }
                update { $0.findings.append(contentsOf: recs) }; recs.forEach { mirror?.finding($0) }
                for (rec, d) in zip(recs, r.findings) where d.confidence.secondOpinion { queueSecondOpinion(rec, insp) }
                if recs.contains(where: { $0.cls == "impairment" }) { red = true }
                if pending == nil, let fu = r.followUp, fu.findingIndex < recs.count { pending = PendingFollowUp(captureId: captureId, inspectionId: inspectionId, note: note, followUp: fu, findingId: recs[fu.findingIndex].id) }
            }
            busy = false; followUp = pending; redAlert = red
            if red { UINotificationFeedbackGenerator().notificationOccurred(.warning) }
        }
    }
    /// One follow-up per capture; the answer is a new single-turn call on a fresh session (D6).
    func answerFollowUp(_ a: String) {
        guard let f = followUp else { return }; followUp = nil
        if f.followUp.kind == "GUARD_CONFIRM", let t = TechGuardAnswer(rawValue: a) { captureNote(f.inspectionId, f.note, techAnswer: t, replace: f.captureId) }
        else { captureNote(f.inspectionId, f.note, followUpAnswer: a, replace: f.captureId) }
    }
    func mutateFinding(_ id: String, _ fn: (inout FindingRec) -> Void) {
        update { s in if let i = s.findings.firstIndex(where: { $0.id == id }) { fn(&s.findings[i]); s.findings[i].rev += 1 } }
        if let f = state.findings.first(where: { $0.id == id }) { mirror?.finding(f) }
    }

    // MARK: cloud jobs
    func rf(_ f: FindingRec) -> ReviewFinding { ReviewFinding(id: f.id, comp: f.comp, loc: f.loc, cls: f.cls, rule: f.rule, text: f.text, note: f.note, rev: f.rev, guardState: f.guardState) }
    func hist(_ bId: String) -> [HistoryItem] { state.history.filter { $0.buildingId == bId }.map { HistoryItem(id: $0.id, inspectionDate: $0.inspectionDate, rule: $0.rule, cls: $0.cls, component: $0.component, location: $0.location, text: $0.text, status: $0.status) } }
    func queueSecondOpinion(_ f: FindingRec, _ i: Inspection) {
        let p = review.secondOpinionPayload(rf(f), context: capture.prompts.contextLine(ctx(i)), company: companyRules)
        let j = JobRec(id: uuid7(), inspectionId: i.id, kind: "SECOND_OPINION", findingId: f.id, baseRev: f.rev, maskedPayload: p.value, createdAt: nowIso())
        update { $0.jobs.append(j) }; mirror?.job(j)
    }
    func queueCloseCheck(_ inspectionId: String) {
        guard let i = inspection(inspectionId) else { return }
        let fs = state.findings.filter { $0.inspectionId == inspectionId }
        let p = review.closeCheckPayload(fs.map(rf), history: hist(i.buildingId), context: capture.prompts.contextLine(ctx(i)), company: companyRules)
        let j = JobRec(id: uuid7(), inspectionId: inspectionId, kind: "CLOSE_CHECK", findingId: nil, baseRev: 0, maskedPayload: p.value, createdAt: nowIso())
        update { s in s.jobs.removeAll { $0.inspectionId == inspectionId && $0.kind == "CLOSE_CHECK" && $0.status == "QUEUED" }; s.jobs.append(j) }; mirror?.job(j)
    }
    func approve(_ jobId: String) { update { s in if let i = s.jobs.firstIndex(where: { $0.id == jobId }) { s.jobs[i].approved = true } }; state.jobs.first { $0.id == jobId }.map { mirror?.job($0) }; runApprovedJobs() }
    func setJob(_ id: String, _ fn: (inout JobRec) -> Void) { update { s in if let i = s.jobs.firstIndex(where: { $0.id == id }) { fn(&s.jobs[i]) } }; state.jobs.first { $0.id == id }.map { mirror?.job($0) } }

    func runApprovedJobs() {
        if live && !online { return }
        let todo = state.jobs.filter { $0.approved && $0.status == "QUEUED" }
        guard !todo.isEmpty else { return }
        Task {
            for job in todo {
                setJob(job.id) { $0.status = "RUNNING" }
                do {
                    // Stored payloads were masked before storage; re-masking keeps MaskedText the only input type.
                    let r = try await provider.review(maskr.run(job.maskedPayload).text, kind: job.kind == "CLOSE_CHECK" ? .closeCheck : .secondOpinion)
                    lastProvenance = Provenance(source: r.source, model: r.modelId, latencyMs: r.latencyMs, bytesSent: r.bytesSent, masked: true, provider: r.providerName)
                    update { s in if r.source == "IN_CLOUD" { s.counters.cloud += 1 } else if r.source == "MOCK" { s.counters.mock += 1 } else { s.counters.fixture += 1 } }
                    guard let doc = review.parse(r.json).doc else { throw NSError(domain: "review", code: 1, userInfo: [NSLocalizedDescriptionKey: "review output invalid"]) }
                    let fs = state.findings.filter { $0.inspectionId == job.inspectionId }
                    let refs = Dictionary(fs.map { ($0.id, FindingRef(rev: $0.rev, cls: $0.cls, rule: $0.rule)) }, uniquingKeysWith: { a, _ in a })
                    let base = job.findingId.map { [$0: job.baseRev] } ?? Dictionary(fs.map { ($0.id, $0.rev) }, uniquingKeysWith: { a, _ in a })
                    let props = review.proposals(doc, findings: refs, baseRevs: base).map { p in
                        ProposalRec(id: uuid7(), jobId: job.id, findingId: p.findingId, type: p.type, from: p.from, to: p.to, escalation: p.escalation, adviceOnly: p.adviceOnly, stale: p.stale, cite: p.cite, reason: p.reason, label: p.label, baseRev: base[p.findingId] ?? 0) }
                    update { $0.proposals.append(contentsOf: props) }; props.forEach { mirror?.proposal($0, inspectionId: job.inspectionId) }
                    if job.kind == "CLOSE_CHECK", let i = inspection(job.inspectionId) {
                        let green = review.greenTagAllowed(hist(i.buildingId), current: fs.map { $0.cls })
                        update { s in if let k = s.inspections.firstIndex(where: { $0.id == i.id }) { s.inspections[k].greenTagAllowed = green; s.inspections[k].closeCheckSummary = doc.summary } }
                        inspection(i.id).map { mirror?.inspection($0) }
                    }
                    setJob(job.id) { $0.status = "DONE" }
                } catch { setJob(job.id) { $0.status = "QUEUED"; $0.error = error.localizedDescription }; message = "Cloud review failed: \(error.localizedDescription)" }
            }
        }
    }
    /// Tech accepts a proposal. Stale and advice-only proposals are refused; the clock never resets.
    func accept(_ pid: String) {
        guard let p = state.proposals.first(where: { $0.id == pid }), let f = state.findings.first(where: { $0.id == p.findingId }) else { return }
        let stale = p.stale || f.rev != p.baseRev
        let existing = Deadlines(supported: true, cls: f.cls, tag: f.tag, owner: f.ownerDue.map { Notice(dueAt: $0, text: f.ownerText ?? "") }, ahj: f.ahjDue.map { Notice(dueAt: $0, text: f.ahjText ?? "", status: "REQUIRED_IF_UNCORRECTED") }, cite: f.cite)
        let st = FindingState(cls: f.cls, rule: f.rule, rev: f.rev, foundAt: f.foundAt, repeatOf: f.repeatOf, escalations: [], deadlines: existing)
        let r = review.accept(st, Proposal(findingId: p.findingId, type: p.type, from: p.from, to: p.to, escalation: p.escalation, adviceOnly: p.adviceOnly, stale: stale, cite: p.cite, reason: p.reason, label: p.label), now: nowIso())
        guard r.ok else { setProposal(pid, stale ? "STALE" : "REJECTED"); message = r.reason; return }
        let s = r.state
        update { a in if let i = a.findings.firstIndex(where: { $0.id == f.id }) {
            a.findings[i].cls = s.cls; a.findings[i].rule = s.rule; a.findings[i].rev = s.rev; a.findings[i].repeatOf = s.repeatOf; a.findings[i].tag = s.deadlines.tag
            a.findings[i].ownerDue = s.deadlines.owner?.dueAt; a.findings[i].ownerText = s.deadlines.owner?.text; a.findings[i].ahjDue = s.deadlines.ahj?.dueAt; a.findings[i].ahjText = s.deadlines.ahj?.text
            a.findings[i].escalations += s.escalations.map { EscRec(from: $0.from, to: $0.to, at: $0.at, by: $0.by) } } }
        state.findings.first { $0.id == f.id }.map { mirror?.finding($0) }
        setProposal(pid, "ACCEPTED")
    }
    func setProposal(_ pid: String, _ status: String) { update { s in if let i = s.proposals.firstIndex(where: { $0.id == pid }) { s.proposals[i].status = status } } }

    // MARK: company rules, sign-off, export, settings
    func correct(_ findingId: String, ruleId: String, reason: String) {
        guard state.role == "senior" else { message = "Only a senior can set company rules."; return }
        guard let f = state.findings.first(where: { $0.id == findingId }), let r = spec.rule(ruleId) else { return }
        let cls = (f.guardState == "ACTIVE" && SEVERITY[r.cls]! < SEVERITY["impairment"]!) ? "impairment" : r.cls
        mutateFinding(findingId) { $0.rule = r.id; $0.cls = cls; $0.comp = r.component }
        let words = f.note.split(separator: " ").prefix(8).joined(separator: " ")
        let cr = CompanyRuleRec(id: uuid7(), component: r.component, pattern: maskr.run(words).text.value, correctedClass: r.cls, ruleId: r.id, reason: reason.isEmpty ? "Senior correction" : reason, author: "senior", createdAt: nowIso())
        update { $0.companyRules.append(cr) }; mirror?.companyRule(cr)
        message = "Company rule saved. Next capture uses it, offline too."
    }
    func signOff(_ id: String) { update { s in if let i = s.inspections.firstIndex(where: { $0.id == id }) { s.inspections[i].status = "SIGNED"; s.inspections[i].signedOffAt = nowIso() } }; inspection(id).map { mirror?.inspection($0) } }
    func csv(_ id: String) -> String {
        guard let i = inspection(id) else { return "" }; let b = building(i.buildingId)
        return Csv.toCsv(state.findings.filter { $0.inspectionId == id }.map { f in ["finding_id": f.id, "building": b?.alias ?? "", "component": f.comp, "location": f.loc, "class": f.cls, "tag": f.tag, "rule": f.rule, "cite": f.cite ?? "", "text": f.text, "original_note": f.note, "label": f.label, "guard_state": f.guardState, "owner_due": f.ownerDue ?? "", "ahj_due": f.ahjDue ?? "", "source": f.provenance.source, "model": f.provenance.model, "signed_off": i.signedOffAt != nil ? "yes" : "no"] })
    }
    func summary(_ id: String) -> String {
        guard let i = inspection(id) else { return "" }; let b = building(i.buildingId)
        var t = "RiserScribe closeout: \(b?.alias ?? "")\nInspection started \(i.startedAt); signed off \(i.signedOffAt ?? "not yet")\nContext: \(capture.prompts.contextLine(ctx(i)))\n"
        if let g = i.greenTagAllowed { t += g ? "GREEN tag allowed.\n" : "No GREEN tag: deficiencies remain (69A-46.041(4)(a)).\n" }
        for f in state.findings where f.inspectionId == id { t += "- [\(f.cls.uppercased()) / \(f.tag)] \(f.text) (\(f.loc.isEmpty ? "location n/a" : f.loc); \(f.rule)\(f.repeatOf.map { "; repeat of \($0)" } ?? ""))\n" }
        return t + "\nDrafted by RiserScribe; reviewed and signed by the licensed technician.\n"
    }
    func noticesFor(_ id: String) -> [(String, String)] {
        guard let i = inspection(id) else { return [] }; let b = building(i.buildingId)
        return state.findings.filter { $0.inspectionId == id && $0.cls != "observation" }.flatMap { f -> [(String, String)] in
            let slots: [String: String?] = ["buildingAlias": b?.alias, "inspectionDate": String(i.startedAt.prefix(10)), "findingText": f.text, "classLabel": classLabel(f.cls), "tag": f.tag, "ownerDue": f.ownerDue, "ahjDue": f.ahjDue, "cite": f.cite, "ruleId": f.rule, "contractorName": "Demo Fire Protection"]
            let o = notices.notice("owner", slots), a = notices.notice("ahj", slots)
            return [(o.subject, o.body), (a.subject, a.body)]
        }
    }
    func setRole(_ r: String) { update { $0.role = r }; mirror?.role(r) }
    func demoReset() { let keep = (state.role, state.teaserShown); state = seed(); state.role = keep.0; state.teaserShown = keep.1; update { _ in }; followUp = nil; lastProvenance = nil }
    func countdown(_ due: String) -> String { dl.countdown(due, nowIso()) }
}

/// Fixture when a recording exists for this exact prompt, else Mock.
final class OfflineProvider: InferenceProvider {
    let name = "OFFLINE"; let fixtures: FixtureProvider?; let mock: MockProvider
    init(fixtures: FixtureProvider?, mock: MockProvider) { self.fixtures = fixtures; self.mock = mock }
    func structure(prompt: String, note: String, mode: InferenceMode) async throws -> InferenceResult {
        if let f = fixtures, f.has(prompt) { return try await f.structure(prompt: prompt, note: note, mode: mode) }
        return try await mock.structure(prompt: prompt, note: note, mode: mode)
    }
    func review(_ masked: MaskedText, kind: ReviewKind) async throws -> InferenceResult {
        if let f = fixtures, f.has(masked.value, review: true) { return try await f.review(masked, kind: kind) }
        return try await mock.review(masked, kind: kind)
    }
}
