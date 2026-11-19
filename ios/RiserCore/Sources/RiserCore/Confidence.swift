import Foundation

public struct ConfidenceInput { public let schemaValid: Bool; public let rule, finalClass: String; public let guardRaised: Bool; public let span, guardState: String
    public init(schemaValid: Bool, rule: String, finalClass: String, guardRaised: Bool, span: String, guardState: String) { self.schemaValid = schemaValid; self.rule = rule; self.finalClass = finalClass; self.guardRaised = guardRaised; self.span = span; self.guardState = guardState } }
public struct ConfidenceResult: Equatable { public let checks: [(String, Bool)]; public let failed: Int; public let label: String; public let secondOpinion: Bool
    public static func == (a: Self, b: Self) -> Bool { a.failed == b.failed && a.label == b.label && a.secondOpinion == b.secondOpinion && a.checks.map { $0.1 } == b.checks.map { $0.1 } }
    public func check(_ k: String) -> Bool { checks.first { $0.0 == k }?.1 ?? false } }

/// Code-computed confidence (section 7.3, D5). Never model self-report.
public final class Confidence {
    let spec: Spec; let chars, words, prefixes: [String]
    public init(_ spec: Spec) { self.spec = spec; let a = spec.confidence["ambiguity"]!; chars = a["chars"]!.strings; words = a["words"]!.strings; prefixes = a["prefixes"]!.strings }
    public func hasAmbiguity(_ span: String) -> Bool {
        let low = span.lowercased()
        if chars.contains(where: { low.contains($0) }) { return true }
        let toks = TextNorm.rawTokens(low)
        if !TextNorm.findPhrases(toks, words).isEmpty { return true }
        return toks.contains { t in prefixes.contains { t.hasPrefix($0) } }
    }
    public func run(_ i: ConfidenceInput) -> ConfidenceResult {
        let r = spec.rule(i.rule)
        let checks: [(String, Bool)] = [
            ("schemaValid", i.schemaValid), ("ruleVerified", r != nil && (r!.cls == i.finalClass || i.guardRaised)), ("noAmbiguity", !hasAmbiguity(i.span)),
            ("notJurisdictionSensitive", r != nil && !r!.jurisdictionSensitive), ("guardNotAmbiguous", i.guardState != "AMBIGUOUS"),
        ]
        let failed = checks.filter { !$0.1 }.count
        let severe = i.finalClass == "critical" || i.finalClass == "impairment"
        let label = (!i.schemaValid || i.guardState == "AMBIGUOUS" || failed >= 2) ? "NEEDS_CALL" : (failed == 1 || severe) ? "CHECK" : "READY"
        return ConfidenceResult(checks: checks, failed: failed, label: label, secondOpinion: label != "READY" || severe || (r?.jurisdictionSensitive ?? false))
    }
}
