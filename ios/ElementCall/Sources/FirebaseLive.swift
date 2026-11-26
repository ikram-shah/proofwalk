import ElementCore
import FirebaseAppCheck
import FirebaseAuth
import FirebaseCore
import FirebaseFirestore
import FirebaseRemoteConfig
import Foundation

/// Release builds: App Attest.
final class AttestProviderFactory: NSObject, AppCheckProviderFactory {
    func createProvider(with app: FirebaseApp) -> AppCheckProvider? { AppAttestProvider(app: app) }
}

struct LiveConfig { let routine, review: String; let maxOut, idleMs: Int; let compile, recordCheck: Bool }

enum FirebaseLive {
    /// Live mode needs GoogleService-Info.plist in the bundle (gitignored, HUMAN_TODO). App Check is set before configure().
    static func configureIfPresent() -> Bool {
        guard Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist") != nil else { return false }
        #if DEBUG
        useFixedDebugToken()
        AppCheck.setAppCheckProviderFactory(AppCheckDebugProviderFactory())
        #else
        AppCheck.setAppCheckProviderFactory(AttestProviderFactory())
        #endif
        FirebaseApp.configure()
        // Offline persistence: writes made under the bridge queue locally and sync when signal returns.
        let settings = FirestoreSettings(); settings.cacheSettings = PersistentCacheSettings()
        Firestore.firestore().settings = settings
        return true
    }

    #if DEBUG
    /// Debug builds use one fixed, registered debug token instead of a new one per install. It comes from
    /// ios/appcheck-debug-token.xcconfig (gitignored, written by scripts/setup-appcheck-dev.sh) through Info.plist
    /// (AppCheckDebugToken) and is handed to the SDK as FIRAAppCheckDebugToken before configure(), so it also works
    /// when the app is opened from the home screen. A FIRAAppCheckDebugToken already set by a scheme or UI test wins.
    /// The value is never logged.
    private static func useFixedDebugToken() {
        let envKey = "FIRAAppCheckDebugToken"
        if let existing = ProcessInfo.processInfo.environment[envKey], !existing.isEmpty { return }
        let raw = Bundle.main.object(forInfoDictionaryKey: "AppCheckDebugToken") as? String ?? ""
        let token = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !token.isEmpty, !token.hasPrefix("$(") else {
            print("App Check: no fixed debug token in this build. Run scripts/setup-appcheck-dev.sh once, then rebuild.")
            return
        }
        setenv(envKey, token, 1)
        // Also the SDK's stored local token, in case the environment was read before this point.
        UserDefaults.standard.set(token, forKey: "GACAppCheckDebugToken")
        print("App Check: using the fixed debug token from ios/appcheck-debug-token.xcconfig")
    }
    #endif

    static func signInAndJoin(org: String) async throws {
        let user: User
        if let current = Auth.auth().currentUser { user = current } else { user = try await Auth.auth().signInAnonymously().user }
        let member = Firestore.firestore().document("orgs/\(org)/members/\(user.uid)")
        // Rules let only members read member docs, so a new user's read of its own doc is denied: that means "not joined yet".
        let joined: Bool
        do { joined = try await member.getDocument(source: .server).exists }
        catch let e as NSError where e.domain == FirestoreErrorDomain && e.code == FirestoreErrorCode.permissionDenied.rawValue { joined = false }
        if !joined { try await member.setData(["role": "inspector", "joinedAt": Int(Date().timeIntervalSince1970 * 1000)]) }
    }

    /// Pull the district from Firestore: bridges, overrides and the route bridges' history (orgs/{org}/...).
    /// Returns Firestore-shaped docs (path → data) for FieldState.fromDocs. Served from the offline cache when there is no signal.
    static func pullDistrict(org: String) async throws -> [(String, JSON)] {
        let db = Firestore.firestore()
        var out: [(String, JSON)] = []
        func add(_ snap: QuerySnapshot) { for d in snap.documents { if let j = json(d.data()) { out.append((d.reference.path, j)) } } }
        let bridges = try await db.collection("orgs/\(org)/bridges").getDocuments()
        add(bridges)
        add(try await db.collection("orgs/\(org)/overrides").getDocuments())
        for b in bridges.documents where (b.data()["status"] as? String) == "today" {
            add(try await b.reference.collection("history").getDocuments())
        }
        return out
    }

    /// Firestore values to ElementCore JSON (timestamps become ISO strings).
    static func json(_ data: [String: Any]) -> JSON? {
        func clean(_ v: Any) -> Any {
            switch v {
            case let t as Timestamp: return ISO8601DateFormatter().string(from: t.dateValue())
            case let d as Date: return ISO8601DateFormatter().string(from: d)
            case let m as [String: Any]: return m.mapValues(clean)
            case let a as [Any]: return a.map(clean)
            case is NSNull, is String, is NSNumber: return v
            default: return String(describing: v)
            }
        }
        guard let bytes = try? JSONSerialization.data(withJSONObject: clean(data)), let text = String(data: bytes, encoding: .utf8) else { return nil }
        return try? JSON.parse(text)
    }

    /// Remote Config carries model names, versions and flags only.
    static func remoteConfig(defaults: [String: String]) async -> LiveConfig {
        let rc = RemoteConfig.remoteConfig()
        rc.setDefaults(defaults.mapValues { $0 as NSObject })
        _ = try? await rc.fetchAndActivate()
        return LiveConfig(routine: rc["model_routine"].stringValue, review: rc["model_review"].stringValue, maxOut: rc["max_output_tokens"].numberValue.intValue,
                          idleMs: rc["idle_ms"].numberValue.intValue, compile: rc["enable_card_compile"].boolValue, recordCheck: rc["enable_record_check"].boolValue)
    }
}

/// Writes local records to Firestore. Firestore's offline cache queues writes made with no signal.
final class FirestoreMirror {
    private let db = Firestore.firestore(); let org: String
    init(org: String) { self.org = org }
    private func doc(_ p: String) -> DocumentReference { db.document("orgs/\(org)/\(p)") }
    /// The signed-in (anonymous) uid. In the public demo org, Firestore rules let only this uid change the inspection it created.
    private var me: String { Auth.auth().currentUser?.uid ?? "" }

    func card(_ sid: String, _ eid: String, json: String, by: String) {
        guard let obj = try? JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any] else { return }
        doc("bridges/\(sid)/cards/\(eid)").setData(["card": obj, "compiledBy": by, "compiledAt": Date()])
    }
    func call(_ c: CallRec, inspection: String) async throws {
        var d: [String: Any] = ["structureId": c.structureId, "elementId": c.elementId, "pack": c.pack, "note": c.note, "unit": c.unit, "label": c.label, "missing": c.missing,
                                "source": c.source, "modelId": c.modelId, "latencyMs": c.latencyMs, "edited": c.edited, "rev": c.rev, "createdAt": c.createdAt,
                                "photo": c.attachments.contains("photo"), "attachments": c.attachments]
        d["defect"] = c.defect ?? NSNull(); d["cs"] = c.cs ?? 0; d["q"] = c.q ?? NSNull(); d["location"] = c.location ?? NSNull()
        try await doc("inspections/\(inspection)").setData(["structureId": c.structureId, "by": me, "syncedAt": Date()], merge: true)
        try await doc("inspections/\(inspection)/calls/\(c.id)").setData(d)
    }
    /// Spark-plan friendly: a downscaled JPEG (under 900 KB) in a Firestore doc, no Cloud Storage bucket needed.
    func photo(_ c: CallRec, inspection: String, jpeg: Data) async throws {
        try await doc("inspections/\(inspection)/calls/\(c.id)/photo/main").setData(["jpegBase64": jpeg.base64EncodedString(), "bytes": jpeg.count])
    }
    func recheck(_ c: CallRec, inspection: String, _ r: RecheckRec) async throws {
        var d: [String: Any] = ["v": r.v, "reason": r.reason, "used": r.used, "modelId": r.modelId, "source": r.source, "baseRev": r.baseRev, "createdAt": r.at]
        d["d"] = r.d ?? NSNull(); d["cs"] = r.cs ?? NSNull()
        try await doc("inspections/\(inspection)/calls/\(c.id)/rechecks/r\(c.rev)").setData(d)
    }
    /// The finished visit and its report on the inspection doc (same shape as web/app/src/store.ts Visit), which the district view reads and Sam, the district engineer, signs off.
    func visit(inspection: String, sid: String, doneAt: String, report: VisitReport, source: String, modelId: String) async throws {
        let obj = (try? JSONSerialization.jsonObject(with: Data(report.stored.utf8))) ?? [:]
        try await doc("inspections/\(inspection)").setData(["structureId": sid, "by": me, "doneAt": doneAt, "report": obj, "reportBy": ["source": source, "modelId": modelId, "at": nowIso()], "syncedAt": Date()], merge: true)
    }
    func record(_ sid: String, _ record: [String: String]) async throws { try await doc("bridges/\(sid)").updateData(["record": record]) }
}
