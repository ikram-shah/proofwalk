import ElementCore
import Foundation
import Network
import SwiftUI
import UserNotifications

/// App logic for Today → Bridge → part → Sent. The state machine lives in ElementCore (FieldState), tested on Linux.
@MainActor final class AppModel: ObservableObject {
    @Published var state = FieldState()
    @Published var online = false
    @Published var syncing = false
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
    var providerLabel: String { live ? "Firebase AI Logic: ratings on the phone first, one Gemini call per visit" : "Demo: fixture or MOCK ratings, visit report worked out in code" }

    init(firebase: FirebaseHybridProvider?) {
        spec = try! Spec { name in try String(contentsOf: Bundle.main.url(forResource: "spec/" + name, withExtension: nil)!, encoding: .utf8) }
        engine = Engine(spec)
        let rc = spec.rcDefaults
        let pv = spec.promptVersion
        let fixtures = Bundle.main.url(forResource: "fixtures", withExtension: "json").flatMap { try? String(contentsOf: $0, encoding: .utf8) }.map {
            FixtureProvider(FixtureProvider.parse($0), promptVersion: pv, routineModel: rc["model_routine"]!.str!, reviewModel: rc["model_review"]!.str!) }
        self.firebase = firebase
        provider = firebase ?? OfflineProvider(fixtures: fixtures, mock: MockProvider(engine.caller))
        // UI tests and demo recordings start from the seed: -resetDemo drops this phone's saved state.
        if ProcessInfo.processInfo.arguments.contains("-resetDemo") { try? FileManager.default.removeItem(at: file); UserDefaults.standard.removeObject(forKey: "pw-install") }
        state = load()
        monitor.pathUpdateHandler = { [weak self] p in
            Task { @MainActor in
                guard let self else { return }
                let was = self.online; self.online = p.status == .satisfied
                if self.online && !was { await self.sync() }
            }
        }
        monitor.start(queue: DispatchQueue(label: "net"))
    }

    // MARK: persistence
    func load() -> FieldState {
        if let d = try? Data(contentsOf: file), let s = try? JSONDecoder().decode(FieldState.self, from: d), !s.bridges.isEmpty { return s }
        let txt = try! String(contentsOf: Bundle.main.url(forResource: "seed", withExtension: "json")!, encoding: .utf8)
        return (try? FieldState.fromSeed(txt)) ?? FieldState()
    }
    func save() { if let d = try? JSONEncoder().encode(state) { try? d.write(to: file, options: .atomic) } }
    func resetDemo() { try? FileManager.default.removeItem(at: file); UserDefaults.standard.removeObject(forKey: "pw-install"); state = load(); save() }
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
            state.mergeDistrict(fresh); save()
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
        state.add(CallRec(id: uuid7(), structureId: sid, elementId: eid, pack: b.pack, note: "Still good, no change since last time.", attachments: [], defect: nil, cs: 1, q: e.totalQty, unit: unit,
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
        guard online, !syncing else { return }
        syncing = true; defer { syncing = false; save() }
        for c in state.pendingUploads {
            // Live mode without a Firestore mirror (setup failed): keep the call queued rather than claim it uploaded.
            if live && mirror == nil { break }
            do {
                if let m = mirror { try await m.call(c, inspection: inspectionId(c.structureId)) }
                state.update(c.id) { $0.uploaded = true }
            } catch { message = "Upload paused: \(error.localizedDescription)"; return }
        }
        for v in state.waitingVisits {
            guard let b = state.bridge(v.structureId) else { continue }
            let calls = state.latestCalls(b.id)
            let hist = partHistory(b.id)
            let issues = state.recordIssues(engine, b.id)
            var report: VisitReport?; var by = "code"; var source = "RULES"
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
                        else { NSLog("ProofWalk: cloud visit report rejected: %@", bad.joined(separator: "; ")); by = "code (cloud report contradicted today's ratings)" }
                    } else { by = "code (cloud report unreadable)" }
                    if report == nil { report = engine.cloud.draftVisit(b.pack, calls: calls.map { VisitCall(elementId: $0.elementId, cs: $0.cs, q: $0.q, note: $0.note, defect: $0.defect) }, history: hist, issues: issues) }
                } catch { message = "The visit report for \(b.name) is waiting: \(cloudErrorText(error))"; continue }
            } else {
                report = engine.cloud.draftVisit(b.pack, calls: calls.map { VisitCall(elementId: $0.elementId, cs: $0.cs, q: $0.q, note: $0.note, defect: $0.defect) }, history: hist, issues: issues)
            }
            guard let report else { continue }
            state.updateVisit(b.id) { $0.reportJSON = report.stored; $0.reportBy = by }
            sent(b.name)
            do { try await mirror?.visit(inspection: inspectionId(b.id), sid: b.id, doneAt: v.doneAt, report: report, source: source, modelId: by); state.updateVisit(b.id) { $0.uploaded = true } }
            catch { message = "Report saved on the phone; upload paused: \(error.localizedDescription)" }
        }
        lastSync = Date()
    }

    /// A visit went out: a toast in the app and a notification (shown when the app is in the background).
    func sent(_ name: String) {
        withAnimation(.smooth) { toast = "\(name) sent. Report ready." }
        let c = UNMutableNotificationContent(); c.title = "Visit sent"; c.body = "\(name): the report is ready for your manager."; c.sound = .default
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
