import Foundation

/// Reads a spec file by name (e.g. "guard.json"). Tests read /spec; the app reads the bundled Resources/spec.
public typealias SpecSource = (String) throws -> String

public struct RuleLine: Equatable {
    public let id, cls, component, summary: String; public let jurisdictionSensitive: Bool; public let cite, reviewStatus: String
    public var compact: String { "\(id)|\(cls)|\(component)|\(summary)" }
}

public let SEVERITY: [String: Int] = ["observation": 0, "noncritical": 1, "critical": 2, "impairment": 3]
public func moreSevere(_ a: String, _ b: String) -> String { (SEVERITY[a] ?? 0) >= (SEVERITY[b] ?? 0) ? a : b }

/// The shared JSON spec, parsed once. Every platform loads the same files.
public final class Spec {
    public let spec, guardSpec, mask, confidence, budget, deadlines, rulePack, fewshot, notices, rcDefaults, components, mock: JSON
    public let structureTemplate, secondOpinionTemplate, closeCheckTemplate: String
    public let rules: [RuleLine]
    private let ruleIndex: [String: RuleLine]

    public init(_ src: SpecSource) throws {
        func o(_ n: String) throws -> JSON { try JSON.parse(try src(n)) }
        spec = try o("spec.json"); guardSpec = try o("guard.json"); mask = try o("mask.json"); confidence = try o("confidence.json")
        budget = try o("budget.json"); deadlines = try o("deadlines.json"); rulePack = try o("rulepack.fl.v1.json"); fewshot = try o("fewshot.json")
        notices = try o("notice_templates.json"); rcDefaults = try o("remoteconfig.defaults.json"); components = try o("components.json"); mock = try o("mock.json")
        structureTemplate = try src("prompts/structure.txt"); secondOpinionTemplate = try src("prompts/second_opinion.txt"); closeCheckTemplate = try src("prompts/close_check.txt")
        rules = (rulePack["rules"]?.arr ?? []).map { r in
            RuleLine(id: r["id"]!.str!, cls: r["class"]!.str!, component: r["component"]!.str!, summary: r["summary"]!.str!,
                     jurisdictionSensitive: r["jurisdictionSensitive"]!.bool!, cite: r["cite"]!.str!, reviewStatus: r["reviewStatus"]!.str!)
        }
        ruleIndex = Dictionary(rules.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
    }
    public var promptVersion: String { spec["promptVersion"]!.str! }
    public var rulePackVersion: String { spec["rulePackVersion"]!.str! }
    public var maxFindings: Int { spec["maxFindings"]!.int! }
    public var jurisdictions: [String] { spec["jurisdictions"]!.strings }
    public func enumValues(_ n: String) -> [String] { spec["enums"]?[n]?.strings ?? [] }
    public func rule(_ id: String) -> RuleLine? { ruleIndex[id] }
}
