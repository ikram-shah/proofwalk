import ElementCore
import Foundation
import Network
import SwiftUI
import UIKit

/// App logic for Route → Bridge → element call → Outbox. The state machine lives in ElementCore (FieldState), tested on Linux.
@MainActor final class AppModel: ObservableObject {
    @Published var state = FieldState()
    @Published var online = false
    @Published var syncing = false
    /// When the last sync pass finished without an error (shown on Outbox).
    @Published var lastSync: Date?
    @Published var message: String? { didSet { if let message { NSLog("ProofWalk: %@", message) } } }
    @Published var liveConfig: LiveConfig?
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
    var providerLabel: String { live ? "Firebase AI Logic (hybrid: on-device first)" : "Offline demo: fixture or MOCK (no Firebase config)" }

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
        if ProcessInfo.processInfo.arguments.contains("-resetDemo") { try? FileManager.default.removeItem(at: file) }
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
    func resetDemo() { try? FileManager.default.removeItem(at: file); state = load(); save() }
    func inspectionId(_ sid: String) -> String { "\(sid)-\(String(state.bridges.first { $0.id == sid }?.routeOrder ?? 0))-\(isoDay())" }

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

    // MARK: cards (night before)
    func card(_ sid: String, _ eid: String) -> Card? {
        if let j = state.cloudCards["\(sid)/\(eid)"], let parsed = try? JSON.parse(j), let c = Card.from(parsed) { return c }
        guard let input = state.cardInput(sid, eid), let b = state.bridge(sid) else { return nil }
        return try? engine.caller.cards.compile(b.pack, input)
    }
    var cardsReady: Int { state.route.reduce(0) { $0 + $1.elements.count } }

    /// Compile tomorrow's cards. In the cloud when there is signal and the flag is on; else in code. Either way they are cached for offline use.
    func compileCards() async {
        var cloudCount = 0
        var cloudError: String?
        for b in state.route { for e in b.elements {
            guard let input = state.cardInput(b.id, e.id), let draft = try? engine.caller.cards.compile(b.pack, input) else { continue }
            var json = draft.json.description; var by = "code"
            if online, live, liveConfig?.compile ?? true {
                let history = state.history.filter { $0.structureId == b.id && $0.elementId == e.id }.map { LastCycle(year: $0.year, cs: $0.cs, qty: $0.qty, defect: $0.defect, note: $0.note) }
                var r: InferenceResult?
                do { r = try await provider.cloud(engine.cloud.compilePayload(draft, history: history), kind: .compile, image: nil) }
                catch { cloudError = cloudErrorText(error) }
                if let r, let parsed = jsonObject(r.json), let c = Card.from(parsed), c.element.id == e.id, c.pack == draft.pack {
                    // Numbers stay from the rule pack: the cloud may rewrite cells and overrides, never bands.
                    var merged = c; merged.defects = c.defects.filter { d in draft.defects.contains { $0.id == d.id } }
                    json = merged.json.description; by = "cloud"; cloudCount += 1
                }
            }
            if by == "cloud" { state.cloudCards["\(b.id)/\(e.id)"] = json } else { state.cloudCards.removeValue(forKey: "\(b.id)/\(e.id)") }
            mirror?.card(b.id, e.id, json: json, by: by)
        } }
        state.cardsCompiledAt = nowIso(); state.cardsCompiledBy = cloudCount > 0 ? "cloud (\(cloudCount))" : "code"
        if cloudCount == 0, let cloudError { message = "Cloud compile unavailable, cards compiled in code: \(cloudError)" }
        save()
    }

    // MARK: the call
    func run(_ card: Card, note: String, attachments: [String]) async -> RunResult {
        await engine.run(card: card, note: note, provider: provider, attachments: attachments)
    }

    @discardableResult
    func accept(sid: String, card: Card, note: String, attachments: [String], run: RunResult?, photo: Data?) -> String {
        let r = run?.result ?? engine.live(card, note, attachments: attachments)
        let id = uuid7()
        var photoFile: String?
        if let photo { let name = "photo-\(id).jpg"; try? photo.write(to: docs.appendingPathComponent(name)); photoFile = name }
        state.add(CallRec(id: id, structureId: sid, elementId: card.element.id, pack: card.pack, note: note, attachments: attachments, defect: r.defect, cs: r.cs, q: r.q, unit: r.unit,
                          location: r.location, label: r.confidence.label, missing: r.checklist.filter { !$0.present }.map { $0.id },
                          source: run?.inference?.source ?? "RULES", modelId: run?.inference?.modelId ?? "code only (no model answer)", latencyMs: run?.inference?.latencyMs ?? 0,
                          edited: false, rev: 0, createdAt: nowIso(), uploaded: false, recheck: nil, photoFile: photoFile))
        save()
        if online { Task { await sync() } }
        return id
    }
    func edit(_ id: String, cs: Int, q: Double?) { state.edit(id, cs: cs, q: q); save(); if online { Task { await sync() } } }

    // MARK: sync (back in coverage)
    func photoData(_ c: CallRec) -> Data? { c.photoFile.flatMap { try? Data(contentsOf: docs.appendingPathComponent($0)) } }
    func history(_ c: CallRec) -> [LastCycle] { state.history.filter { $0.structureId == c.structureId && $0.elementId == c.elementId }.map { LastCycle(year: $0.year, cs: $0.cs, qty: $0.qty, defect: $0.defect, note: $0.note) } }

    /// Drain the queue: upload calls (and photo thumbnails), then the cloud re-reads every call with its photo.
    func sync() async {
        guard online, !syncing else { return }
        syncing = true; defer { syncing = false; save() }
        for c in state.pendingUploads {
            // Live mode without a Firestore mirror (setup failed): keep the call queued rather than claim it uploaded.
            if live && mirror == nil { break }
            do {
                if let m = mirror {
                    try await m.call(c, inspection: inspectionId(c.structureId))
                    if let p = photoData(c).flatMap({ downscale($0) }) { try await m.photo(c, inspection: inspectionId(c.structureId), jpeg: p) }
                }
                state.update(c.id) { $0.uploaded = true }
            } catch { message = "Upload paused: \(error.localizedDescription)"; return }
        }
        for c in state.awaitingRecheck {
            let payload = engine.cloud.recheckPayload(c.pack, state.fieldCall(c), note: c.note, history: history(c))
            let image = photoData(c).flatMap { downscale($0) }.map { ImagePart(mimeType: "image/jpeg", data: $0) }
            do {
                let res = try await provider.cloud(payload, kind: .recheck, image: image)
                guard let doc = engine.cloud.parseRecheck(res.json).doc else { message = "Re-check for \(c.elementId): unreadable answer from \(res.modelId)"; continue }
                let rec = RecheckRec(v: doc.v, d: doc.d, cs: doc.cs, reason: doc.reason, used: doc.used, modelId: res.modelId, source: res.source, baseRev: c.rev, at: nowIso())
                state.update(c.id) { $0.recheck = rec }
                try? await mirror?.recheck(c, inspection: inspectionId(c.structureId), rec)
            } catch { message = "Re-check paused: \(cloudErrorText(error))"; return }
        }
        lastSync = Date()
    }
    func outcome(_ c: CallRec) -> String {
        guard let r = c.recheck else { return "PENDING" }
        return Cloud.outcome(defect: c.defect, cs: c.cs, RecheckDoc(v: r.v, d: r.d, cs: r.cs, q: nil, reason: r.reason, used: r.used))
    }

    /// Short, readable cloud error (the SDK's localizedDescription is just "error 0").
    func cloudErrorText(_ error: Error) -> String {
        let d = String(describing: error)
        if let r = d.range(of: "message: \""), let e = d[r.upperBound...].firstIndex(of: "\"") { return String(d[r.upperBound..<e]) }
        return String(d.prefix(200))
    }

    func downscale(_ data: Data, maxSide: CGFloat = 1024) -> Data? {
        guard let img = UIImage(data: data) else { return nil }
        let s = min(1, maxSide / max(img.size.width, img.size.height))
        let size = CGSize(width: img.size.width * s, height: img.size.height * s)
        let out = UIGraphicsImageRenderer(size: size).image { _ in img.draw(in: CGRect(origin: .zero, size: size)) }
        var q: CGFloat = 0.7
        var jpeg = out.jpegData(compressionQuality: q)
        while let j = jpeg, j.count > 900_000, q > 0.2 { q -= 0.15; jpeg = out.jpegData(compressionQuality: q) }
        return jpeg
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
