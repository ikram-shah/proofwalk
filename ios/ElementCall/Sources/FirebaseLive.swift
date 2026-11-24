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

    static func signInAndJoin(org: String) async throws {
        let user: User
        if let current = Auth.auth().currentUser { user = current } else { user = try await Auth.auth().signInAnonymously().user }
        let member = Firestore.firestore().document("orgs/\(org)/members/\(user.uid)")
        // The rules let only members read member docs, so "permission denied" here means "not joined yet". Other errors still throw.
        var joined = false
        do { joined = try await member.getDocument().exists }
        catch let e as NSError where e.domain == FirestoreErrorDomain && e.code == FirestoreErrorCode.Code.permissionDenied.rawValue { joined = false }
        if !joined { try await member.setData(["role": "inspector", "joinedAt": Int(Date().timeIntervalSince1970 * 1000)]) }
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

    func card(_ sid: String, _ eid: String, json: String, by: String) {
        guard let obj = try? JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any] else { return }
        doc("bridges/\(sid)/cards/\(eid)").setData(["card": obj, "compiledBy": by, "compiledAt": Date()])
    }
    func call(_ c: CallRec, inspection: String) async throws {
        var d: [String: Any] = ["structureId": c.structureId, "elementId": c.elementId, "pack": c.pack, "note": c.note, "unit": c.unit, "label": c.label, "missing": c.missing,
                                "source": c.source, "modelId": c.modelId, "latencyMs": c.latencyMs, "edited": c.edited, "rev": c.rev, "createdAt": c.createdAt,
                                "photo": c.attachments.contains("photo"), "attachments": c.attachments]
        d["defect"] = c.defect ?? NSNull(); d["cs"] = c.cs ?? 0; d["q"] = c.q ?? NSNull(); d["location"] = c.location ?? NSNull()
        try await doc("inspections/\(inspection)").setData(["structureId": c.structureId, "syncedAt": Date()], merge: true)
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
    func record(_ sid: String, _ record: [String: String]) async throws { try await doc("bridges/\(sid)").updateData(["record": record]) }
}
