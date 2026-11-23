import Foundation

public struct LastCycle: Equatable {
    public let year, cs: Int; public let qty: Double; public let defect: String?; public let note: String
    public init(year: Int, cs: Int, qty: Double, defect: String?, note: String) { self.year = year; self.cs = cs; self.qty = qty; self.defect = defect; self.note = note }
    public var json: JSON { .object([("year", .number(Double(year))), ("cs", .number(Double(cs))), ("qty", .number(qty)), ("defect", defect.map { .string($0) } ?? .null), ("note", .string(note))]) }
    public static func from(_ j: JSON?) -> LastCycle? { guard let j = j, !j.isNull else { return nil }; return LastCycle(year: j["year"]!.int!, cs: j["cs"]!.int!, qty: j["qty"]!.num!, defect: j["defect"]?.str, note: j["note"]!.str!) }
}
public struct CardInput {
    public let structureId, bridgeName, elementId: String; public let totalQty: Double; public let fractureCritical: Bool; public let last: LastCycle?; public let overrides: [String]
    public init(structureId: String, bridgeName: String, elementId: String, totalQty: Double, fractureCritical: Bool, last: LastCycle?, overrides: [String]) {
        self.structureId = structureId; self.bridgeName = bridgeName; self.elementId = elementId; self.totalQty = totalQty; self.fractureCritical = fractureCritical; self.last = last; self.overrides = overrides
    }
    public static func from(_ j: JSON) -> CardInput {
        CardInput(structureId: j["structureId"]!.str!, bridgeName: j["bridgeName"]!.str!, elementId: j["elementId"]!.str!, totalQty: j["totalQty"]!.num!,
                  fractureCritical: j["fractureCritical"]!.bool!, last: LastCycle.from(j["last"]), overrides: j["overrides"]!.strings)
    }
}
public struct CardDefect { public let id, name: String; public var cells: [String: String]; public let bands: String; public let needs: [String: [Int]] }
public struct CardElement { public let id, name, unit: String; public let totalQty: Double; public let fractureCritical: Bool }
public struct Card {
    public let pack, structureId, bridgeName: String; public let element: CardElement; public let last: LastCycle?
    public var defects: [CardDefect]; public let evidence: [(id: Int, label: String)]; public let overrides: [String]
    /// Same key order as TypeScript JSON.stringify of the card.
    public var json: JSON {
        func keys<T>(_ d: [String: T]) -> [String] { d.keys.sorted { (Int($0) ?? 0) < (Int($1) ?? 0) } }
        return .object([
            ("pack", .string(pack)), ("structureId", .string(structureId)), ("bridgeName", .string(bridgeName)),
            ("element", .object([("id", .string(element.id)), ("name", .string(element.name)), ("unit", .string(element.unit)), ("totalQty", .number(element.totalQty)), ("fractureCritical", .bool(element.fractureCritical))])),
            ("last", last?.json ?? .null),
            ("defects", .array(defects.map { d in .object([("id", .string(d.id)), ("name", .string(d.name)), ("cells", .object(keys(d.cells).map { ($0, .string(d.cells[$0]!)) })), ("bands", .string(d.bands)),
                                                           ("needs", .object(keys(d.needs).map { k in (k, .array(d.needs[k]!.map { .number(Double($0)) })) }))]) })),
            ("evidence", .array(evidence.map { .object([("id", .number(Double($0.id))), ("label", .string($0.label))]) })),
            ("overrides", .array(overrides.map { .string($0) })),
        ])
    }
}
public struct CardError: Error { public let message: String }

public let UNITS: [String: String] = ["width": "in", "thickness": "in", "depth": "in", "diameter": "in", "area": "sf", "length": "ft", "count": "ea", "pct": "%"]

public final class Cards {
    let spec: Spec
    public init(_ spec: Spec) { self.spec = spec }
    public static func bandsText(_ p: RulePack, _ kind: String, _ bands: [Band]) -> String {
        let unit = UNITS[kind] ?? ""; var parts: [String] = []; var prev: Double?
        for b in bands {
            let lv = p.levelName(b.cs)
            if let v = b.below { parts.append("\(lv) <\(fmt(v))"); prev = v }
            else if let v = b.atMost { parts.append("\(lv) <=\(fmt(v))"); prev = v }
            else { parts.append(prev.map { "\(lv) >\(fmt($0))" } ?? lv) }
        }
        return "\(kind)\(unit.isEmpty ? "" : " " + unit): \(parts.joined(separator: ", "))"
    }
    /// Night-before card, compiled in code from the rule pack and last cycle.
    public func compile(_ packName: String, _ i: CardInput) throws -> Card {
        let p = try spec.pack(packName)
        guard let el = p.element(i.elementId) else { throw CardError(message: "element \(i.elementId) not in pack \(packName)") }
        let defects = el.defects.map { id -> CardDefect in
            let d = p.defect(id)!
            return CardDefect(id: d.id, name: d.name, cells: d.cells, bands: d.measure.map { Cards.bandsText(p, $0.kind, $0.bands) }.joined(separator: "; "), needs: d.evidence)
        }
        return Card(pack: packName, structureId: i.structureId, bridgeName: i.bridgeName,
                    element: CardElement(id: el.id, name: el.name, unit: el.unit, totalQty: i.totalQty, fractureCritical: i.fractureCritical),
                    last: i.last, defects: defects, evidence: p.evidence.map { ($0.id, $0.label) }, overrides: i.overrides)
    }
    /// The card as the on-device model sees it.
    public func text(_ card: Card) -> String {
        let p = spec.packs[card.pack]!; let el = card.element; var L: [String] = []
        L.append("PACK \(card.pack) | STRUCTURE \(card.structureId) \(card.bridgeName)")
        L.append("ELEMENT \(el.id) \(el.name) | unit \(el.unit) | total \(fmt(el.totalQty)) | fracture critical: \(el.fractureCritical ? "yes" : "no")")
        if let l = card.last { L.append("LAST \(l.year): \(p.levelName(l.cs)) \(fmt(l.qty)) \(el.unit), defect \(l.defect ?? "none"). Note: \(l.note)") } else { L.append("LAST none") }
        L.append("LEVELS " + (1...4).map { p.levelLong($0) }.joined(separator: ", "))
        L.append("EVIDENCE " + card.evidence.map { "\($0.id) \($0.label)" }.joined(separator: "; "))
        for d in card.defects {
            L.append("DEFECT \(d.id) \(d.name)")
            for k in 1...4 { if let c = d.cells[String(k)], c != "-" { L.append(" \(p.levelName(k)): \(c)") } }
            if !d.bands.isEmpty { L.append(" bands \(d.bands)") }
            let needs = d.needs.keys.sorted().filter { !d.needs[$0]!.isEmpty }.map { "\(p.levelName(Int($0)!)): \(d.needs[$0]!.map(String.init).joined(separator: ","))" }
            if !needs.isEmpty { L.append(" needs " + needs.joined(separator: "; ")) }
        }
        for o in card.overrides { L.append("RULE \(o)") }
        return L.joined(separator: "\n")
    }
}
