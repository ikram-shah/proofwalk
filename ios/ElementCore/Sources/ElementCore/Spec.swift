import Foundation

/// Reads a spec file by name (e.g. "evidence.json"). Tests read /spec; the app reads the bundled Resources/spec.
public typealias SpecSource = (String) throws -> String

public struct Band { public let cs: Int; public let below: Double?; public let atMost: Double? }
public struct MeasureRule { public let kind: String; public let bands: [Band] }
public struct Cue { public let phrase: String; public let cs: Int }
public struct Defect {
    public let id, name: String; public let keywords: [String]; public let cells: [String: String]; public let measure: [MeasureRule]
    public let cues: [Cue]; public let evidence: [String: [Int]]; public let verified: Bool; public let cite: String
}
public struct ElementDef { public let id, name, unit: String; public let defects: [String] }
public struct Detect { public let defect, location: Bool; public let measure, any, requireAny: [String]?; public let attachment, requireAttachment: String? }
public struct EvidenceItem { public let id: Int; public let key, label, why: String; public let detect: Detect }
public struct RecordItem { public let id, label: String }
public struct RulePack {
    public let pack, version, title, levelPrefix, source: String; public let levels: [String: String]
    public let evidence: [EvidenceItem]; public let clearPhrases: [String]; public let always, changeEvidence, priority: [Int]; public let cues: [Cue]; public let criticalCues: [String]
    public let recordItems: [RecordItem]; public let elements: [ElementDef]; public let defects: [Defect]
    public func defect(_ id: String) -> Defect? { defects.first { $0.id == id } }
    public func element(_ id: String) -> ElementDef? { elements.first { $0.id == id } }
    /// "CS2" for bridges, "Moderate" for packs without a prefix.
    public func levelName(_ cs: Int) -> String { levelPrefix.isEmpty ? (levels[String(cs)] ?? String(cs)) : "\(levelPrefix)\(cs)" }
    public func levelLong(_ cs: Int) -> String { levelPrefix.isEmpty ? (levels[String(cs)] ?? String(cs)) : "\(levelPrefix)\(cs) \(levels[String(cs)] ?? "")" }

    init(_ j: JSON) {
        func cues(_ a: JSON?) -> [Cue] { (a?.arr ?? []).map { Cue(phrase: $0["phrase"]!.str!, cs: $0["cs"]!.int!) } }
        pack = j["pack"]!.str!; version = j["version"]!.str!; title = j["title"]!.str!; levelPrefix = j["levelPrefix"]!.str!; source = j["source"]!.str!
        levels = Dictionary((j["levels"]!.obj!).map { ($0.0, $0.1.str!) }, uniquingKeysWith: { a, _ in a })
        evidence = j["evidence"]!.arr!.map { e in
            let d = e["detect"]!
            return EvidenceItem(id: e["id"]!.int!, key: e["key"]!.str!, label: e["label"]!.str!, why: e["why"]!.str!,
                                detect: Detect(defect: d["defect"]?.bool ?? false, location: d["location"]?.bool ?? false, measure: d["measure"].map { $0.strings },
                                               any: d["any"].map { $0.strings }, requireAny: d["requireAny"].map { $0.strings }, attachment: d["attachment"]?.str, requireAttachment: d["requireAttachment"]?.str))
        }
        clearPhrases = j["clearPhrases"]!.strings; always = j["always"]!.arr!.map { $0.int! }; changeEvidence = j["changeEvidence"]!.arr!.map { $0.int! }; priority = j["priority"]!.arr!.map { $0.int! }
        self.cues = cues(j["cues"]); criticalCues = j["criticalCues"]!.strings
        recordItems = j["recordItems"]!.arr!.map { RecordItem(id: $0["id"]!.str!, label: $0["label"]!.str!) }
        elements = j["elements"]!.arr!.map { ElementDef(id: $0["id"]!.str!, name: $0["name"]!.str!, unit: $0["unit"]!.str!, defects: $0["defects"]!.strings) }
        defects = j["defects"]!.arr!.map { d in
            Defect(id: d["id"]!.str!, name: d["name"]!.str!, keywords: d["keywords"]!.strings,
                   cells: Dictionary(d["cells"]!.obj!.map { ($0.0, $0.1.str!) }, uniquingKeysWith: { a, _ in a }),
                   measure: d["measure"]!.arr!.map { m in MeasureRule(kind: m["kind"]!.str!, bands: m["bands"]!.arr!.map { Band(cs: $0["cs"]!.int!, below: $0["below"]?.num, atMost: $0["atMost"]?.num) }) },
                   cues: cues(d["cues"]), evidence: Dictionary(d["evidence"]!.obj!.map { ($0.0, $0.1.arr!.map { $0.int! }) }, uniquingKeysWith: { a, _ in a }),
                   verified: d["verified"]!.bool!, cite: d["cite"]!.str!)
        }
    }
}

public struct UnknownPack: Error { public let name: String }

/// The shared JSON spec, parsed once. Every platform loads the same files.
public final class Spec {
    public let spec, evidence, mask, confidence, budget, mock, rcDefaults, schemaOnDevice, schemaRecheck, schemaRecord, schemaCard: JSON
    public let callTemplate, compileTemplate, recheckTemplate, recordTemplate: String
    public let packs: [String: RulePack]
    public let packNames: [String]

    public init(_ src: SpecSource) throws {
        func o(_ n: String) throws -> JSON { try JSON.parse(try src(n)) }
        spec = try o("spec.json")
        let f = spec["files"]!
        evidence = try o(f["evidence"]!.str!); mask = try o(f["mask"]!.str!); confidence = try o(f["confidence"]!.str!); budget = try o(f["budget"]!.str!)
        mock = try o(f["mock"]!.str!); rcDefaults = try o(f["remoteConfigDefaults"]!.str!)
        schemaOnDevice = try o(f["schemaOnDevice"]!.str!); schemaRecheck = try o(f["schemaRecheck"]!.str!); schemaRecord = try o(f["schemaRecord"]!.str!); schemaCard = try o(f["schemaCard"]!.str!)
        let p = f["prompts"]!
        callTemplate = try src(p["call"]!.str!); compileTemplate = try src(p["compileCard"]!.str!); recheckTemplate = try src(p["recheck"]!.str!); recordTemplate = try src(p["recordCheck"]!.str!)
        var packs: [String: RulePack] = [:]; var names: [String] = []
        for (name, file) in f["packs"]!.obj! { packs[name] = RulePack(try o(file.str!)); names.append(name) }
        self.packs = packs; packNames = names
    }
    public func pack(_ name: String) throws -> RulePack { guard let p = packs[name] else { throw UnknownPack(name: name) }; return p }
    public var promptVersion: String { spec["promptVersion"]!.str! }
    public var rulePackVersion: String { spec["rulePackVersion"]!.str! }
    public var maxOutputTokens: Int { spec["maxOutputTokens"]!.int! }
    public var cloudMaxOutputTokens: Int { spec["cloudMaxOutputTokens"]?.int ?? 128 }
    public func enumValues(_ n: String) -> [String] { spec["enums"]?[n]?.strings ?? [] }
}
