import Foundation

public struct Notice: Equatable { public let dueAt, text: String; public let status: String?; public init(dueAt: String, text: String, status: String? = nil) { self.dueAt = dueAt; self.text = text; self.status = status } }
public struct Deadlines: Equatable { public let supported: Bool; public let cls, tag: String; public var owner, ahj: Notice?; public let cite: String?
    public init(supported: Bool, cls: String, tag: String, owner: Notice?, ahj: Notice?, cite: String?) { self.supported = supported; self.cls = cls; self.tag = tag; self.owner = owner; self.ahj = ahj; self.cite = cite } }

/// Owner and AHJ deadlines from code, never from a model (section 7.8).
public final class DeadlineCalc {
    let spec: Spec
    let fmt: DateFormatter = { let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = TimeZone(identifier: "UTC"); f.dateFormat = "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'"; return f }()
    let fmtNoMs: DateFormatter = { let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = TimeZone(identifier: "UTC"); f.dateFormat = "yyyy-MM-dd'T'HH:mm:ss'Z'"; return f }()
    public init(_ spec: Spec) { self.spec = spec }
    public func iso(_ d: Date) -> String { fmt.string(from: d) }
    public func parse(_ s: String) -> Date { fmt.date(from: s) ?? fmtNoMs.date(from: s) ?? Date(timeIntervalSince1970: 0) }
    func ms(_ s: String) -> Int64 { Int64((parse(s).timeIntervalSince1970 * 1000).rounded()) }
    func isoMs(_ m: Int64) -> String { iso(Date(timeIntervalSince1970: Double(m) / 1000)) }

    public func compute(_ cls: String, _ j: String, _ foundAt: String, _ correctedAt: String? = nil) -> Deadlines {
        let tag = spec.deadlines["defaultTags"]?[cls]?.str ?? "NONE"
        guard spec.jurisdictions.contains(j), let row = spec.deadlines[j]?[cls] else { return Deadlines(supported: false, cls: cls, tag: tag, owner: nil, ahj: nil, cite: nil) }
        let t0 = ms(foundAt), H: Int64 = 3_600_000
        let owner = row["ownerHours"]?.int.map { Notice(dueAt: isoMs(t0 + Int64($0) * H), text: row["ownerText"]?.str ?? "") }
        let ahj = row["ahjHours"]?.int.map { h -> Notice in
            let due = t0 + Int64(h) * H
            let fixed = correctedAt.map { ms($0) <= due } ?? false
            return Notice(dueAt: isoMs(due), text: row["ahjText"]?.str ?? "", status: fixed ? "NOT_REQUIRED" : "REQUIRED_IF_UNCORRECTED")
        }
        return Deadlines(supported: true, cls: cls, tag: row["tag"]!.str!, owner: owner, ahj: ahj, cite: row["cite"]?.str)
    }
    func earlier(_ a: Notice?, _ b: Notice?) -> Notice? { guard let a = a else { return b }; guard let b = b else { return a }; return ms(a.dueAt) <= ms(b.dueAt) ? a : b }
    /// Escalation adds deadlines but never resets or extends a clock (D11).
    public func escalate(_ e: Deadlines, _ newClass: String, _ j: String, _ foundAt: String, _ correctedAt: String? = nil) -> Deadlines {
        if SEVERITY[newClass]! <= SEVERITY[e.cls]! { return e }
        var n = compute(newClass, j, foundAt, correctedAt); n.owner = earlier(e.owner, n.owner); n.ahj = earlier(e.ahj, n.ahj); return n
    }
    public func countdown(_ dueAt: String, _ now: String) -> String {
        var s = max(0, (ms(dueAt) - ms(now)) / 1000); let h = s / 3600; s -= h * 3600; let m = s / 60; s -= m * 60
        return String(format: "%02lld:%02lld:%02lld", h, m, s)
    }
}
