import ElementCore
import Foundation
import Network
import SwiftUI
import UserNotifications

/// App logic for Today → Bridge → part → Sent. The state machine lives in ElementCore (FieldState), tested on Linux.
@MainActor final class AppModel: ObservableObject {
    @Published var state = FieldState()
    /// The saved state (or the seed) has loaded. It loads off the main thread so the launch screen doesn't wait on it.
    @Published private(set) var ready = false
    /// The network path is up (NWPathMonitor).
    @Published private(set) var netUp = false
    /// "Pretend no signal" (Settings, or the -offline launch argument): uploads and the cloud report wait, exactly as with
    /// no coverage. Ratings are unaffected: they run on the phone either way.
    @Published var simulateOffline = ProcessInfo.processInfo.arguments.contains("-offline") {
        didSet { if !simulateOffline && online { Task { await sync() } } }
    }
    var online: Bool { netUp && !simulateOffline }
    @Published var syncing = false
    /// The bridge whose visit report is being written right now (the one cloud call per visit).
    @Published var reporting: String?
    /// Why a visit's report is still waiting after a try (cloud error), by bridge id. Retried on the next sync.
    @Published var reportError: [String: String] = [:]
    /// When the last sync pass finished.
    @Published var lastSync: Date?
    @Published var message: String? { didSet { if let message { NSLog("ProofWalk: %@", message) } } }
    @Published var liveConfig: LiveConfig?
    /// One-line toast at the top of the app ("Story Rd sent. Report ready.").
    @Published var toast: String?
    /// Where the route and history came from: the bundled seed, or the live pull from Firestore.
    @Published var districtSource = "bundled seed" { didSet { NSLog("ProofWalk district: %@", districtSource) } }

    let spec: Spec; let engine: Engine
    var provider: InferenceProvider
    let firebase: FirebaseHybridProvider?
    var mirror: FirestoreMirror?
    private let monitor = NWPathMonitor()
    private let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    private var file: URL { docs.appendingPathComponent("elementcall-state.json") }
    var live: Bool { firebase != nil }
    var idleMs: Int { liveConfig?.idleMs ?? (spec.rcDefaults["idle_ms"]?.int ?? 700) }

    private(set) var loadTask: Task<Void, Never>?

    init(spec: Spec, firebase: FirebaseHybridProvider?) {
        self.spec = spec
        engine = Engine(spec)
        let rc = spec.rcDefaults
        let pv = spec.promptVersion
        let fixtures = Bundle.main.url(forResource: "fixtures", withExtension: "json").flatMap { try? String(contentsOf: $0, encoding: .utf8) }.map {
            FixtureProvider(FixtureProvider.parse($0), promptVersion: pv, routineModel: rc["model_routine"]!.str!, reviewModel: rc["model_review"]!.str!) }
        self.firebase = firebase
        // Live: Firebase AI Logic hybrid. No Firebase: Apple's on-device model directly when the phone has it, else labelled mock.
        let mode = ProcessInfo.processInfo.environment["EC_AI_MODE"]
        if let firebase { provider = firebase }
        else if mode != "mock" && AppleOnDeviceProvider.available { provider = AppleOnDeviceProvider() }
        else { provider = OfflineProvider(fixtures: fixtures, mock: MockProvider(engine.caller)) }
        // UI tests and demo recordings start from the seed: -resetDemo drops this phone's saved state.
        if ProcessInfo.processInfo.arguments.contains("-resetDemo") { try? FileManager.default.removeItem(at: file); UserDefaults.standard.removeObject(forKey: "pw-install") }
        let file = self.file
        loadTask = Task {
            let s = await Task.detached(priority: .userInitiated) { AppModel.load(file) }.value
            state = s; ready = true
            if online { await sync() }
        }
        monitor.pathUpdateHandler = { [weak self] p in
            Task { @MainActor in
                guard let self else { return }
                let was = self.online; self.netUp = p.status == .satisfied
                if self.online && !was { await self.sync() }
            }
        }
        monitor.start(queue: DispatchQueue(label: "net"))
    }

    // MARK: persistence
    nonisolated static func load(_ file: URL) -> FieldState {
        var s: FieldState
        if let d = try? Data(contentsOf: file), let saved = try? JSONDecoder().decode(FieldState.self, from: d), !saved.bridges.isEmpty { s = saved }
        else {
            let txt = try! String(contentsOf: Bundle.main.url(forResource: "seed", withExtension: "json")!, encoding: .utf8)
            s = (try? FieldState.fromSeed(txt)) ?? FieldState()
        }
        applyInventory(&s)
        return s
    }
    /// The phone's full part list for the route bridges (Resources/inventory.json), over the seed or a live pull. Idempotent.
    nonisolated static func applyInventory(_ s: inout FieldState) {
        guard let u = Bundle.main.url(forResource: "inventory", withExtension: "json"), let t = try? String(contentsOf: u, encoding: .utf8) else { return }
        try? s.applyInventory(t)
    }
    func save() { guard ready else { return }; if let d = try? JSONEncoder().encode(state) { try? d.write(to: file, options: .atomic) } }
    func resetDemo() {
        try? FileManager.default.removeItem(at: file); UserDefaults.standard.removeObject(forKey: "pw-install")
        state = AppModel.load(file); reportError = [:]; save()
    }
    /// One inspection doc per bridge, day and install. The public demo's rules let only the anonymous user who created an
    /// inspection change it, so the id carries this install's own suffix (new after a demo reset): a doc another install
    /// made today under the same bridge and day can never block this one's uploads.
    func inspectionId(_ sid: String) -> String { "\(sid)-\(String(state.bridges.first { $0.id == sid }?.routeOrder ?? 0))-\(isoDay())-\(installTag)" }
    var installTag: String {
        if let t = UserDefaults.standard.string(forKey: "pw-install") { return t }
        let t = String(uuid7().suffix(8)); UserDefaults.standard.set(t, forKey: "pw-install"); return t
    }

    /// Live mode: refresh route, history and overrides from Firestore orgs/{org}; calls made on this phone stay.
    func pullDistrict() async {
        do {
            let docs = try await FirebaseLive.pullDistrict(org: state.orgId)
            let fresh = FieldState.fromDocs(orgId: state.orgId, docs: docs)
            if fresh.route.isEmpty { districtSource = "bundled seed (Firestore returned no route bridges)"; return }
            state.mergeDistrict(fresh); AppModel.applyInventory(&state); save()
            districtSource = "Firestore orgs/\(state.orgId) · \(fresh.bridges.count) bridges"
        } catch { districtSource = "bundled seed (Firestore: \(error.localizedDescription))" }
    }

    // MARK: cards
    /// The part's card: compiled in code on the phone from the rule pack, last cycle and overrides (no signal needed).
    func card(_ sid: String, _ eid: String) -> Card? {
        if let j = state.cloudCards["\(sid)/\(eid)"], let parsed = try? JSON.parse(j), let c = Card.from(parsed) { return c }
        guard let input = state.cardInput(sid, eid), let b = state.bridge(sid) else { return nil }
        return try? engine.caller.cards.compile(b.pack, input)
    }

    // MARK: rating a part
    /// The phone rates the part: the on-device model first, the code layer when it cannot answer.
    func run(_ card: Card, note: String) async -> RunResult { await engine.run(card: card, note: note, provider: provider) }

    /// The follow-up question the phone model wrote ("a"), when it wrote one and it is not a photo request (this app is voice only).
    func askOf(_ raw: String) -> String? {
        guard let a = modelObject(raw)?["a"]?.str?.trimmingCharacters(in: .whitespacesAndNewlines), !a.isEmpty,
              a.range(of: "photo|picture|camera|shot", options: [.regularExpression, .caseInsensitive]) == nil else { return nil }
        return plain(a)
    }

    @discardableResult
    func save(sid: String, card: Card, note: String, result r: CallResult, run: RunResult?, cs: Int?) -> String {
        let id = uuid7()
        state.add(CallRec(id: id, structureId: sid, elementId: card.element.id, pack: card.pack, note: note, attachments: [], defect: r.defect, cs: cs ?? r.cs, q: r.q, unit: r.unit,
                          location: r.location, label: r.confidence.label, missing: r.checklist.filter { !$0.present && $0.id != photoItem }.map { $0.id },
                          source: run?.inference?.source ?? "RULES", modelId: run?.inference?.modelId ?? "code only (no model answer)", latencyMs: run?.inference?.latencyMs ?? 0,
                          edited: cs != nil && cs != r.cs, rev: 0, createdAt: nowIso(), uploaded: false, recheck: nil, photoFile: nil))
        save()
        if online { Task { await sync() } }
        return id
    }

    /// "Still Good": the part was Good last time and nothing has changed. Saved as Good, whole quantity, no model call.
    func stillGood(sid: String, eid: String) {
        guard let b = state.bridge(sid), let e = b.elements.first(where: { $0.id == eid }), let unit = spec.packs[b.pack]?.element(eid)?.unit else { return }
        state.add(CallRec(id: uuid7(), structureId: sid, elementId: eid, pack: b.pack, note: "Looked at today: no defects seen, Good as last time.", attachments: [], defect: nil, cs: 1, q: e.totalQty, unit: unit,
                          location: nil, label: "READY", missing: [], source: "RULES", modelId: "code only", latencyMs: 0, edited: false, rev: 0, createdAt: nowIso(), uploaded: false, recheck: nil, photoFile: nil))
        save()
    }

    /// Done with this bridge: the visit waits on the phone until there is signal, then one cloud call writes its report.
    func finishVisit(_ sid: String) {
        state.finish(sid, at: nowIso()); save()
        if online { Task { await sync() } }
    }
    func report(_ sid: String) -> VisitReport? { VisitReport.fromStored(state.visit(sid)?.reportJSON) }

    // MARK: sync (back in coverage)
    func partHistory(_ sid: String) -> [PartCycle] {
        state.history.filter { $0.structureId == sid }.map { PartCycle(elementId: $0.elementId, cycle: LastCycle(year: $0.year, cs: $0.cs, qty: $0.qty, defect: $0.defect, note: $0.note)) }
    }

    /// Upload the ratings, then one call per finished visit. Live: Gemini (routine model) through Firebase AI Logic.
    /// Demo: the same report worked out in code, labelled as such.
    func sync() async {
        guard ready, online, !syncing else { return }
        syncing = true; defer { syncing = false; reporting = nil; save() }
        for c in state.pendingUploads {
            // Live mode without a Firestore mirror (setup failed): keep the call queued rather than claim it uploaded.
            if live && mirror == nil { break }
            do {
                if let m = mirror { try await m.call(c, inspection: inspectionId(c.structureId)) }
                state.update(c.id) { $0.uploaded = true }
            } catch { message = "Upload paused: \(cloudErrorText(error))"; return }
        }
        for v in state.waitingVisits {
            guard let b = state.bridge(v.structureId), online else { continue }
            reporting = b.id
            let calls = state.latestCalls(b.id)
            let hist = partHistory(b.id)
            let issues = state.recordIssues(engine, b.id)
            let draft = { self.engine.cloud.draftVisit(b.pack, calls: calls.map { VisitCall(elementId: $0.elementId, cs: $0.cs, q: $0.q, note: $0.note, defect: $0.defect) }, history: hist, issues: issues) }
            var report: VisitReport?; var by = "code"; var source = "RULES"; var note: String?
            if live {
                let summary = BridgeSummary(structureId: b.id, name: b.name, elements: b.elements.map { (id: $0.id, totalQty: $0.totalQty) }, record: b.record.mapValues { Optional($0) })
                let payload = engine.cloud.recordPayload(b.pack, summary, calls: calls.map { (state.fieldCall($0), $0.note) }, history: Cloud.visitHistory(hist))
                do {
                    let res = try await provider.cloud(payload, kind: .record, image: nil)
                    // Today's ratings win: a report that contradicts them, or reads broken, is not used; the code report stands in.
                    let last = Dictionary(b.elements.compactMap { e in pastCycles(b.id, e.id).last.map { (e.id, $0.cs) } }, uniquingKeysWith: { a, _ in a })
                    if let r = engine.cloud.parseVisit(res.json, pack: b.pack).report {
                        let bad = engine.cloud.checkVisit(b.pack, r, today: calls.map { ($0.elementId, $0.cs) }, last: last)
                        if bad.isEmpty { report = r; by = res.modelId; source = res.source }
                        else {
                            NSLog("ProofWalk: cloud visit report rejected: %@", bad.joined(separator: "; "))
                            by = "code (cloud report contradicted today's ratings)"; note = disagreement(bad[0], sid: b.id)
                        }
                    } else if res.json.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        by = "code (cloud declined)"; note = "The cloud model returned no report."
                    } else { by = "code (cloud report unreadable)"; note = "The cloud answer could not be read." }
                } catch {
                    let why = cloudErrorText(error)
                    // A safety-filter block won't change on a retry: write the report in code now instead of waiting forever.
                    if Self.isRefusal(why) { by = "code (cloud declined)"; note = "The cloud model declined this visit (safety filter)." }
                    else { reportError[b.id] = why; message = "The report for \(b.name) is waiting: \(why)"; continue }
                }
            }
            if report == nil { report = draft() }
            guard let report else { continue }
            reportError[b.id] = nil
            state.updateVisit(b.id) { $0.reportJSON = report.stored; $0.reportBy = by; $0.reportNote = note }
            sent(b.name)
            do { try await mirror?.visit(inspection: inspectionId(b.id), sid: b.id, doneAt: v.doneAt, report: report, source: source, modelId: by); state.updateVisit(b.id) { $0.uploaded = true } }
            catch { message = "Report saved on the phone; upload paused: \(cloudErrorText(error))" }
        }
        lastSync = Date()
    }

    /// checkVisit's first reason in plain words: "change 12: says Good, rated Fair today" → "Deck: cloud said Good, you rated Fair".
    func disagreement(_ text: String, sid: String) -> String {
        var t = text
        if let r = t.range(of: #"^change (\w+): "#, options: .regularExpression) {
            let id = String(t[r].dropFirst(7).dropLast(2)); t.replaceSubrange(r, with: partName(sid, id) + ": ")
        } else { t = t.prefix(1).uppercased() + t.dropFirst() }
        return plain(t.replacingOccurrences(of: "says ", with: "cloud said ").replacingOccurrences(of: ", rated ", with: ", you rated ").replacingOccurrences(of: " today", with: ""))
    }

    /// A safety or policy block (Gemini finishReason SAFETY/PROHIBITED_CONTENT, Apple guardrails).
    nonisolated static func isRefusal(_ text: String) -> Bool {
        text.range(of: "safety|blocked|prohibited|guardrail|refus|responseStoppedEarly|unsafe", options: [.regularExpression, .caseInsensitive]) != nil
    }

    /// Where a finished visit's cloud check stands, in a few words, for the bridge card, the bridge screen, Sync and the report.
    enum ReportState: Equatable { case notDone, waiting, checking, failed(String), cloud(String), disagreed, declined, unreadable, code }
    func reportState(_ sid: String) -> ReportState {
        guard let v = state.visit(sid) else { return .notDone }
        guard v.reportJSON != nil else {
            if reporting == sid { return .checking }
            if let e = reportError[sid] { return .failed(e) }
            return online ? .checking : .waiting
        }
        let by = v.reportBy ?? "code"
        if by.hasPrefix("code (cloud report contradicted") { return .disagreed }
        if by.hasPrefix("code (cloud declined") { return .declined }
        if by.hasPrefix("code (cloud report unreadable") { return .unreadable }
        if by.hasPrefix("code") { return .code }
        return .cloud(modelName(by))
    }

    /// A model id from the SDK response in plain words: "gemini-3.5-flash-lite" → "Gemini 3.5 Flash-Lite".
    func modelName(_ id: String) -> String {
        if id.hasPrefix("apple-foundation-models") { return "Apple on-device model" }
        guard id.hasPrefix("gemini") else { return id }
        return id.split(separator: "-").map { w in w.first?.isNumber == true ? String(w) : w.prefix(1).uppercased() + w.dropFirst() }
            .joined(separator: " ").replacingOccurrences(of: "Flash Lite", with: "Flash-Lite")
    }

    /// A visit went out: a toast in the app and a notification (shown when the app is in the background).
    func sent(_ name: String) {
        withAnimation(.smooth) { toast = "\(name) sent. Report ready." }
        let c = UNMutableNotificationContent(); c.title = "Visit sent"; c.body = "\(name): the report is ready for Sam, the district engineer."; c.sound = .default
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "sent-\(name)", content: c, trigger: nil))
    }

    /// Pack text in plain words: "CS2" becomes "Fair". The inspector never sees condition-state codes.
    func plain(_ text: String, pack: String = "bridge") -> String {
        guard let p = spec.packs[pack] else { return text }
        var out = text
        for k in 1...4 { out = out.replacingOccurrences(of: "\\bCS\(k)\\b", with: p.levels[String(k)] ?? String(k), options: .regularExpression) }
        return out
    }
    /// The pack's "Photo with scale" item. It stays in the rule pack (the eval scores it); this voice-only app never asks for it.
    var photoItem: Int { spec.packs["bridge"]?.evidence.first { $0.key == "photo_scale" }?.id ?? 6 }

    /// Short, readable cloud error (the SDK's localizedDescription is just "error 0").
    func cloudErrorText(_ error: Error) -> String {
        let d = String(describing: error)
        if let r = d.range(of: "message: \""), let e = d[r.upperBound...].firstIndex(of: "\"") { return String(d[r.upperBound..<e]) }
        return String(d.prefix(200))
    }
}

/// UUIDv7: time-ordered client IDs so offline writes and late cloud results match the same call.
func uuid7() -> String {
    var b = [UInt8](repeating: 0, count: 16); for i in 0..<16 { b[i] = UInt8.random(in: 0...255) }
    let ms = UInt64(Date().timeIntervalSince1970 * 1000)
    for i in 0..<6 { b[i] = UInt8((ms >> (40 - 8 * UInt64(i))) & 0xff) }
    b[6] = (b[6] & 0x0f) | 0x70; b[8] = (b[8] & 0x3f) | 0x80
    let c = Array(b.map { String(format: "%02x", $0) }.joined())
    return "\(String(c[0..<8]))-\(String(c[8..<12]))-\(String(c[12..<16]))-\(String(c[16..<20]))-\(String(c[20..<32]))"
}
let isoFmt: DateFormatter = { let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = TimeZone(identifier: "UTC"); f.dateFormat = "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'"; return f }()
func nowIso() -> String { isoFmt.string(from: Date()) }
func isoDay() -> String { String(nowIso().prefix(10)) }
