import Foundation

struct Building: Codable, Identifiable, Hashable { let id, alias, systemType, occupancy, sprinklered, jurisdiction: String; let routeOrder: Int }
struct HistoryRec: Codable, Identifiable { let id, buildingId, inspectionDate, rule, cls, component, location, text, status: String }
struct Inspection: Codable, Identifiable { let id, buildingId, systemType, occupancy, sprinklered, startedAt: String; var status = "IN_PROGRESS"; var signedOffAt: String?; var greenTagAllowed: Bool?; var closeCheckSummary: String? }
struct Provenance: Codable { let source, model: String; let latencyMs, bytesSent: Int; let masked: Bool; let provider: String }
struct EscRec: Codable { let from, to, at, by: String }
struct FindingRec: Codable, Identifiable {
    let id, inspectionId, captureId, note: String
    var comp, loc, cls: String; let modelClass: String?; var rule, text: String; let ask: String?
    let guardState: String; let guardRaised, fromGuard: Bool; let guardTrigger: String?; var techConfirmed: Bool
    let label: String; let checks: [String: Bool]; var rev: Int; let provenance: Provenance
    let foundAt: String; var tag: String; var ownerDue, ownerText, ahjDue, ahjText, cite: String?
    var repeatOf: String?; var escalations: [EscRec]; let createdAt: String
}
struct JobRec: Codable, Identifiable { let id, inspectionId, kind: String; let findingId: String?; let baseRev: Int; let maskedPayload: String; var approved = false; var status = "QUEUED"; var error: String?; let createdAt: String }
struct ProposalRec: Codable, Identifiable { let id, jobId, findingId, type: String; let from, to: String?; let escalation, adviceOnly, stale: Bool; let cite: String?; let reason, label: String; var status = "PENDING"; let baseRev: Int }
struct CompanyRuleRec: Codable, Identifiable { let id, component, pattern, correctedClass, ruleId, reason, author, createdAt: String }
struct Counters: Codable { var onDevice = 0, cloud = 0, mock = 0, fixture = 0 }
struct AppState: Codable {
    var buildings: [Building] = [], history: [HistoryRec] = [], inspections: [Inspection] = [], findings: [FindingRec] = []
    var jobs: [JobRec] = [], proposals: [ProposalRec] = [], companyRules: [CompanyRuleRec] = []
    var role = "tech"; var counters = Counters(); var teaserShown = false
}

/// UUIDv7: time-ordered client IDs so offline writes and late cloud results match the same finding.
func uuid7() -> String {
    var b = [UInt8](repeating: 0, count: 16); for i in 0..<16 { b[i] = UInt8.random(in: 0...255) }
    let ms = UInt64(Date().timeIntervalSince1970 * 1000)
    for i in 0..<6 { b[i] = UInt8((ms >> (40 - 8 * UInt64(i))) & 0xff) }
    b[6] = (b[6] & 0x0f) | 0x70; b[8] = (b[8] & 0x3f) | 0x80
    let h = b.map { String(format: "%02x", $0) }.joined()
    let c = Array(h)
    return "\(String(c[0..<8]))-\(String(c[8..<12]))-\(String(c[12..<16]))-\(String(c[16..<20]))-\(String(c[20..<32]))"
}
let isoFmt: DateFormatter = { let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = TimeZone(identifier: "UTC"); f.dateFormat = "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'"; return f }()
func nowIso() -> String { isoFmt.string(from: Date()) }
func classLabel(_ c: String) -> String { ["impairment": "Impairment", "critical": "Critical deficiency", "noncritical": "Noncritical deficiency"][c] ?? "Observation" }
