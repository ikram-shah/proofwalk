import FirebaseAppCheck
import FirebaseAuth
import FirebaseCore
import FirebaseFirestore
import FirebaseRemoteConfig
import Foundation

let ORG = "demo-org"

/// Release builds: App Attest.
final class AttestProviderFactory: NSObject, AppCheckProviderFactory {
    func createProvider(with app: FirebaseApp) -> AppCheckProvider? { AppAttestProvider(app: app) }
}

enum FirebaseLive {
    /// Live mode needs GoogleService-Info.plist in the bundle (gitignored, HUMAN_TODO H2). App Check is set before configure().
    static func configureIfPresent() -> Bool {
        guard Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist") != nil else { return false }
        #if DEBUG
        AppCheck.setAppCheckProviderFactory(AppCheckDebugProviderFactory())
        #else
        AppCheck.setAppCheckProviderFactory(AttestProviderFactory())
        #endif
        FirebaseApp.configure()
        return true
    }

    static func signInAndJoin(role: String) async throws {
        let user = try await Auth.auth().currentUser ?? Auth.auth().signInAnonymously().user
        let member = Firestore.firestore().document("orgs/\(ORG)/members/\(user.uid)")
        if try await !member.getDocument().exists { try await member.setData(["role": role, "joinedAt": Int(Date().timeIntervalSince1970 * 1000)]) }
    }

    /// Remote Config carries model names, versions and flags only (D7).
    static func remoteConfig(defaults: [String: String]) async -> (routine: String, review: String, maxOut: Int) {
        let rc = RemoteConfig.remoteConfig()
        rc.setDefaults(defaults.mapValues { $0 as NSObject })
        _ = try? await rc.fetchAndActivate()
        return (rc["model_routine"].stringValue, rc["model_review"].stringValue, rc["max_output_tokens"].numberValue.intValue)
    }
}

/// Writes local changes to Firestore; offline persistence queues writes with no signal.
final class FirestoreMirror {
    private let db = Firestore.firestore()
    private func doc(_ p: String) -> DocumentReference { db.document("orgs/\(ORG)/\(p)") }
    private func dict<T: Encodable>(_ v: T) -> [String: Any] { (try? JSONSerialization.jsonObject(with: JSONEncoder().encode(v))) as? [String: Any] ?? [:] }
    func inspection(_ i: Inspection) { doc("inspections/\(i.id)").setData(dict(i), merge: true) }
    func finding(_ f: FindingRec) { doc("inspections/\(f.inspectionId)/findings/\(f.id)").setData(dict(f)) }
    func job(_ j: JobRec) { doc("inspections/\(j.inspectionId)/jobs/\(j.id)").setData(dict(j)) }
    func proposal(_ p: ProposalRec, inspectionId: String) { doc("inspections/\(inspectionId)/findings/\(p.findingId)/proposals/\(p.id)").setData(dict(p)) }
    func companyRule(_ r: CompanyRuleRec) { doc("companyRules/\(r.id)").setData(dict(r)) }
    func role(_ r: String) { if let uid = Auth.auth().currentUser?.uid { doc("members/\(uid)").updateData(["role": r]) } }
}
