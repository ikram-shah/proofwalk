import Foundation

public struct RecordElement { public let id: String; public let totalQty: Double; public let unit: String; public let lastCs: Int?
    public init(id: String, totalQty: Double, unit: String, lastCs: Int?) { self.id = id; self.totalQty = totalQty; self.unit = unit; self.lastCs = lastCs } }
public struct RecordCall { public let elementId: String; public let cs: Int?; public let q: Double?; public let changeExplained: Bool
    public init(elementId: String, cs: Int?, q: Double?, changeExplained: Bool) { self.elementId = elementId; self.cs = cs; self.q = q; self.changeExplained = changeExplained } }
public struct QueueRow: Equatable { public let status: String; public let disagreements, pending: [String]; public let issues: Int
    public var json: JSON { .object([("status", .string(status)), ("disagreements", .array(disagreements.map { .string($0) })), ("pending", .array(pending.map { .string($0) })), ("issues", .number(Double(issues)))]) } }

/// Deterministic whole-bridge checks and the district engineer's queue.
public final class Records {
    let spec: Spec
    public init(_ spec: Spec) { self.spec = spec }
    public func check(_ packName: String, elements: [RecordElement], calls: [RecordCall], record: [String: String?]) -> [RecordIssue] {
        let p = spec.packs[packName]!; var out: [RecordIssue] = []
        for el in elements {
            let cs = calls.filter { $0.elementId == el.id }
            if cs.isEmpty { out.append(RecordIssue(kind: "NOT_INSPECTED", elementId: el.id, item: nil, text: "Element \(el.id) has no call this cycle.")); continue }
            let sum = cs.reduce(0.0) { $0 + ($1.q ?? 0) }
            if sum > el.totalQty { out.append(RecordIssue(kind: "QUANTITY", elementId: el.id, item: nil, text: "Element \(el.id): quantities add to \(fmt(sum)) \(el.unit), element total is \(fmt(el.totalQty)) \(el.unit).")) }
            for c in cs { if let l = el.lastCs, let x = c.cs, x > l, !c.changeExplained {
                out.append(RecordIssue(kind: "UNEXPLAINED_CHANGE", elementId: el.id, item: nil, text: "Element \(el.id) went from \(p.levelName(l)) to \(p.levelName(x)) without the change evidence.")) } }
        }
        for r in p.recordItems { let v = (record[r.id] ?? nil) ?? ""; if v.isEmpty { out.append(RecordIssue(kind: "RECORD_BLANK", elementId: nil, item: r.id, text: "\(r.id) \(r.label) is blank.")) } }
        return out
    }
    public static func queueRow(_ calls: [(id: String, outcome: String)], issues: Int) -> QueueRow {
        let dis = calls.filter { $0.outcome == "DISAGREE" || $0.outcome == "UNSURE" }.map { $0.id }
        let pen = calls.filter { $0.outcome == "PENDING" }.map { $0.id }
        let status = !dis.isEmpty ? "DISAGREEMENT" : issues > 0 ? "RECORD_CONFLICT" : (!pen.isEmpty || calls.isEmpty) ? "PENDING" : "READY"
        return QueueRow(status: status, disagreements: dis, pending: pen, issues: issues)
    }
    public func queueOrder(_ rows: [(id: String, status: String)]) -> [String] {
        let order = spec.enumValues("queue")
        return rows.enumerated().sorted { a, b in
            let x = order.firstIndex(of: a.element.status) ?? 99, y = order.firstIndex(of: b.element.status) ?? 99
            return x != y ? x < y : a.offset < b.offset
        }.map { $0.element.id }
    }
}
