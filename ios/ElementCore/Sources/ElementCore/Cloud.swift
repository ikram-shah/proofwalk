import Foundation

public struct FieldCall {
    public let pack, elementId: String; public let defect: String?; public let cs: Int?; public let q: Double?; public let unit: String; public let location: String?; public let photo: Bool; public let source: String
    public init(pack: String, elementId: String, defect: String?, cs: Int?, q: Double?, unit: String, location: String?, photo: Bool, source: String) {
        self.pack = pack; self.elementId = elementId; self.defect = defect; self.cs = cs; self.q = q; self.unit = unit; self.location = location; self.photo = photo; self.source = source
    }
    public static func from(_ j: JSON) -> FieldCall {
        FieldCall(pack: j["pack"]!.str!, elementId: j["elementId"]!.str!, defect: j["defect"]?.str, cs: isInt(j["cs"]), q: j["q"]?.num, unit: j["unit"]!.str!, location: j["location"]?.str, photo: j["photo"]!.bool!, source: j["source"]!.str!)
    }
}
public struct BridgeSummary {
    public let structureId, name: String; public let elements: [(id: String, totalQty: Double)]; public let record: [String: String?]
    public init(structureId: String, name: String, elements: [(id: String, totalQty: Double)], record: [String: String?]) { self.structureId = structureId; self.name = name; self.elements = elements; self.record = record }
}
public struct RecheckDoc: Equatable {
    public let v: String; public let d: String?; public let cs: Int?; public let q: Double?; public let reason: String; public let used: [String]
    public init(v: String, d: String?, cs: Int?, q: Double?, reason: String, used: [String]) { self.v = v; self.d = d; self.cs = cs; self.q = q; self.reason = reason; self.used = used }
    public var json: JSON { .object([("v", .string(v)), ("d", d.map { .string($0) } ?? .null), ("cs", cs.map { .number(Double($0)) } ?? .null), ("q", q.map { .number($0) } ?? .null), ("reason", .string(reason)), ("used", .array(used.map { .string($0) }))]) }
}
public struct RecordIssue: Equatable, Codable {
    public let kind: String; public let elementId, item: String?; public let text: String
    public init(kind: String, elementId: String?, item: String?, text: String) { self.kind = kind; self.elementId = elementId; self.item = item; self.text = text }
    public var json: JSON { .object([("kind", .string(kind)), ("elementId", elementId.map { .string($0) } ?? .null), ("item", item.map { .string($0) } ?? .null), ("text", .string(text))]) }
}

/// Cloud request builders (ONLY_IN_CLOUD) and parsers: card compile, re-check, record check.
public final class Cloud {
    let spec: Spec; let mask: Mask; let cards: Cards
    public init(_ spec: Spec) { self.spec = spec; mask = Mask(spec); cards = Cards(spec) }

    static let slotRe = try! NSRegularExpression(pattern: "\\{\\{([A-Z_]+)\\}\\}")
    static func fill(_ tpl: String, _ slots: [String: String]) -> String {
        let ns = tpl as NSString; var out = ""; var last = 0
        for m in slotRe.matches(in: tpl, range: NSRange(location: 0, length: ns.length)) {
            out += ns.substring(with: NSRange(location: last, length: m.range.location - last)) + (slots[ns.substring(with: m.range(at: 1))] ?? "")
            last = m.range.location + m.range.length
        }
        return out + ns.substring(from: last)
    }

    /// Full pack text for one element. App-generated, no user data.
    public func manualText(_ packName: String, _ elementId: String) -> String {
        guard let p = spec.packs[packName], let el = p.element(elementId) else { return "" }
        var L = ["\(el.id) \(el.name) (unit \(el.unit)). Source: \(p.source)."]
        for id in el.defects {
            let d = p.defect(id)!
            L.append("DEFECT \(d.id) \(d.name) [\(d.verified ? "verified" : "not verified"); \(d.cite)]")
            for k in 1...4 { L.append(" \(p.levelName(k)): \(d.cells[String(k)] ?? "")") }
        }
        return L.joined(separator: "\n")
    }
    public func historyText(_ packName: String, _ h: [LastCycle]) -> String {
        let p = spec.packs[packName]!
        return mask.run(h.isEmpty ? "none" : h.map { "\($0.year): \(p.levelName($0.cs)) \(fmt($0.qty)), defect \($0.defect ?? "none"). \($0.note)" }.joined(separator: "\n")).text.value
    }
    func callJSON(_ c: FieldCall) -> JSON {
        .object([("pack", .string(c.pack)), ("element", .string(c.elementId)), ("d", c.defect.map { .string($0) } ?? .null), ("cs", c.cs.map { .number(Double($0)) } ?? .null), ("q", c.q.map { .number($0) } ?? .null),
                 ("unit", .string(c.unit)), ("location", c.location.map { .string($0) } ?? .null), ("photo", .bool(c.photo)), ("source", .string(c.source))])
    }
    /// Re-check request for one call. Every user-derived part passes the mask.
    public func recheckPayload(_ packName: String, _ call: FieldCall, note: String, history: [LastCycle]) -> MaskedText {
        .trusted(Cloud.fill(spec.recheckTemplate, ["CALL": mask.run(callJSON(call).description).text.value, "NOTE": mask.run(note).text.value,
                                                   "MANUAL": manualText(packName, call.elementId), "HISTORY": historyText(packName, history)]))
    }
    public func recordPayload(_ packName: String, _ b: BridgeSummary, calls: [(FieldCall, String)], history: [LastCycle]) -> MaskedText {
        let p = spec.packs[packName]!
        let bridge = JSON.object([("structureId", .string(b.structureId)), ("name", .string(b.name)), ("elements", .array(b.elements.map { .object([("id", .string($0.id)), ("totalQty", .number($0.totalQty))]) }))])
        let cs = JSON.array(calls.map { c, note in .object([("element", .string(c.elementId)), ("d", c.defect.map { .string($0) } ?? .null), ("cs", c.cs.map { .number(Double($0)) } ?? .null), ("q", c.q.map { .number($0) } ?? .null),
                                                         ("location", c.location.map { .string($0) } ?? .null), ("photo", .bool(c.photo)), ("note", .string(note))]) })
        let rec = p.recordItems.map { r -> String in let v = (b.record[r.id] ?? nil) ?? ""; return "\(r.id) \(r.label): \(v.isEmpty ? "BLANK" : v)" }.joined(separator: "\n")
        return .trusted(Cloud.fill(spec.recordTemplate, ["BRIDGE": mask.run(bridge.description).text.value, "CALLS": mask.run(cs.description).text.value, "RECORD": rec.isEmpty ? "none" : rec, "HISTORY": historyText(packName, history),
                                                    "TODAY": todayText(packName, calls.map { ($0.0.elementId, $0.0.cs) })]))
    }
    /// Today's rating per part, in words, as the final word for the visit report: "[12] Deck, reinforced concrete: Fair (CS2)". Same as web/core todayText.
    public func todayText(_ packName: String, _ calls: [(String, Int?)]) -> String {
        let p = spec.packs[packName]!
        let lines = calls.map { id, cs in "[\(id)] \(p.element(id)?.name ?? id): " + (cs.map { "\(p.levels[String($0)] ?? String($0)) (\(p.levelName($0)))" } ?? "not rated") }
        return lines.isEmpty ? "none" : lines.joined(separator: "\n")
    }
    public func compilePayload(_ card: Card, history: [LastCycle]) -> MaskedText {
        .trusted(Cloud.fill(spec.compileTemplate, ["CARD_JSON": mask.run(card.json.description).text.value, "MANUAL": manualText(card.pack, card.element.id),
                                                   "OVERRIDES": card.overrides.isEmpty ? "none" : mask.run(card.overrides.joined(separator: "\n")).text.value, "HISTORY": historyText(card.pack, history)]))
    }

    public func parseRecheck(_ raw: String) -> (ok: Bool, doc: RecheckDoc?, errors: [String]) {
        guard let o = jsonObject(raw) else { return (false, nil, ["no JSON object"]) }
        guard let v = o["v"]?.str, spec.enumValues("verdict").contains(v) else { return (false, nil, ["bad v"]) }
        var errors: [String] = []
        let d = o["d"]?.str.map { $0.trimmingCharacters(in: .whitespacesAndNewlines).uppercased() } ?? isInt(o["d"]).map { String($0) }
        var cs: Int?; if let c = isInt(o["cs"]), c >= 1, c <= 4 { cs = c }
        if present(o["cs"]) && cs == nil { errors.append("cs") }
        let q = o["q"]?.num.flatMap { $0.isFinite ? $0 : nil }
        let allowed = spec.enumValues("used")
        let used = (o["used"]?.arr ?? []).compactMap { $0.str }.filter { allowed.contains($0) }
        return (errors.isEmpty, RecheckDoc(v: v, d: d, cs: cs, q: q, reason: o["reason"]?.str ?? "", used: used), errors)
    }
    public static func outcome(defect: String?, cs: Int?, _ doc: RecheckDoc?) -> String {
        guard let doc = doc else { return "PENDING" }
        if doc.v == "UNSURE" { return "UNSURE" }
        if doc.v == "AGREE" && (doc.cs == nil || doc.cs == cs) && (doc.d == nil || doc.d == defect) { return "AGREE" }
        return "DISAGREE"
    }
    public func parseRecord(_ raw: String) -> (ok: Bool, issues: [RecordIssue], narrative: String, errors: [String]) {
        guard let o = jsonObject(raw), let arr = o["issues"]?.arr else { return (false, [], "", ["no issues array"]) }
        var errors: [String] = []; var issues: [RecordIssue] = []
        let kinds = spec.enumValues("recordIssue")
        for (i, x) in arr.enumerated() {
            guard let k = x["kind"]?.str, kinds.contains(k), let t = x["text"]?.str else { errors.append("issues[\(i)]"); continue }
            issues.append(RecordIssue(kind: k, elementId: x["elementId"]?.str, item: x["item"]?.str, text: t))
        }
        return (errors.isEmpty, issues, o["narrative"]?.str ?? "", errors)
    }
}
