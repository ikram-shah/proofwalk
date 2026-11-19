import Foundation

public struct DraftFinding { public let comp, loc, finalClass, rule, text: String; public let ask, modelClass: String?; public let guardState: String; public let guardRaised: Bool; public let guardSpan: GuardSpan?; public let fromGuard: Bool; public let confidence: ConfidenceResult }
public struct FollowUp: Equatable { public let findingIndex: Int; public let kind, question: String; public let chips: [String] }
public struct GuardApplied { public let finding: Finding; public let span: GuardSpan?; public let raised, injected: Bool; public let modelClass: String? }
public struct CaptureResult { public let note: String; public let prompt: BuiltPrompt?; public let inference: InferenceResult?; public let schemaValid: Bool; public let parseErrors: [String]; public let rawText: String; public let guardResult: GuardResult; public let findings: [DraftFinding]; public let followUp: FollowUp?; public let status: String; public let error: String? }
public enum TechGuardAnswer: String, CaseIterable { case stillClosed = "Still closed", restored = "Restored", closedForTest = "Closed for test" }
public struct FollowUpInput { public let guardState, loc, finalClass: String; public let ask: String?; public init(guardState: String, loc: String, finalClass: String, ask: String?) { self.guardState = guardState; self.loc = loc; self.finalClass = finalClass; self.ask = ask } }

/// Capture loop (section 5.2): guard pre-pass, budgeted prompt, inference, parse, guard post-pass, confidence, follow-up.
public final class Capture {
    public let spec: Spec; public let text: TextNorm; public let guardr: Guard; public let prompts: PromptBuilder; public let parser: Parser; public let confidence: Confidence
    let catToComp, catToRule: [String: String]
    let sev = ["ACTIVE": 3, "AMBIGUOUS": 2, "RESTORED_OR_TEST": 1, "NONE": 0]
    public init(_ spec: Spec) {
        self.spec = spec; text = TextNorm(spec); guardr = Guard(spec, text: text); prompts = PromptBuilder(spec, text: text, guardr: guardr, budget: Budget(spec))
        parser = Parser(spec); confidence = Confidence(spec)
        func m(_ k: String) -> [String: String] { Dictionary((spec.components[k]?.obj ?? []).map { ($0.0, $0.1.str!) }, uniquingKeysWith: { a, _ in a }) }
        catToComp = m("guardCategoryToComponent"); catToRule = m("guardCategoryToRule")
    }
    /// Only a tech tap can lower the guard.
    public func applyTechAnswer(_ g: GuardResult, _ a: TechGuardAnswer?) -> GuardResult {
        guard let a = a else { return g }
        let to = a == .stillClosed ? "ACTIVE" : "RESTORED_OR_TEST"
        let spans = g.spans.map { s -> GuardSpan in var t = s; if s.state == "AMBIGUOUS" { t.state = to }; return t }
        return GuardResult(state: spans.reduce("NONE") { sev[$1.state]! > sev[$0]! ? $1.state : $0 }, spans: spans)
    }
    /// Final class is the more severe of model and guard (D4). Missing impairments are injected.
    public func applyGuard(_ findings: [Finding], _ g: GuardResult) -> [GuardApplied] {
        var out = findings.map { GuardApplied(finding: $0, span: nil, raised: false, injected: false, modelClass: $0.cls) }
        for s in g.spans where s.state == "ACTIVE" || s.state == "AMBIGUOUS" {
            let cat = guardr.categoryOf(s.subject)
            let idx = out.firstIndex { $0.span == nil && $0.finding.comp == catToComp[cat] } ?? out.firstIndex { $0.span == nil && $0.finding.cls == "impairment" }
            if let i = idx {
                let t = out[i]
                if t.finding.cls != "impairment" { var f = t.finding; f.cls = moreSevere(f.cls, "impairment"); out[i] = GuardApplied(finding: f, span: s, raised: true, injected: false, modelClass: t.modelClass) }
                else { out[i] = GuardApplied(finding: t.finding, span: s, raised: t.raised, injected: t.injected, modelClass: t.modelClass) }
            } else {
                let r = spec.rule(catToRule[cat]!)!
                out.append(GuardApplied(finding: Finding(comp: r.component, loc: "", cls: "impairment", rule: r.id, text: "Guard: \(s.subject) \(s.trigger) (from note; confirm)", ask: nil), span: s, raised: true, injected: true, modelClass: nil))
            }
        }
        return out
    }
    /// At most one follow-up per capture (section 7.4).
    public func chooseFollowUp(_ f: [FollowUpInput]) -> FollowUp? {
        if let a = f.firstIndex(where: { $0.guardState == "AMBIGUOUS" }) { return FollowUp(findingIndex: a, kind: "GUARD_CONFIRM", question: "Is it still closed?", chips: TechGuardAnswer.allCases.map { $0.rawValue }) }
        if let n = f.firstIndex(where: { $0.loc.isEmpty }), f[n].finalClass != "observation" { return FollowUp(findingIndex: n, kind: "LOCATION", question: "Where is this?", chips: []) }
        var best = -1
        for (i, x) in f.enumerated() where x.ask != nil && (best < 0 || SEVERITY[x.finalClass]! > SEVERITY[f[best].finalClass]!) { best = i }
        return best >= 0 ? FollowUp(findingIndex: best, kind: "MODEL_ASK", question: f[best].ask!, chips: ["Yes", "No", "Not sure"]) : nil
    }
    public func finalize(_ note: String, _ ok: Bool, _ findings: [Finding], _ g: GuardResult) -> [DraftFinding] {
        applyGuard(findings, g).map { a in
            let gs = a.span?.state ?? "NONE"
            let c = confidence.run(ConfidenceInput(schemaValid: ok, rule: a.finding.rule, finalClass: a.finding.cls, guardRaised: a.raised, span: note, guardState: gs))
            return DraftFinding(comp: a.finding.comp, loc: a.finding.loc, finalClass: a.finding.cls, rule: a.finding.rule, text: a.finding.text, ask: a.finding.ask, modelClass: a.modelClass, guardState: gs, guardRaised: a.raised, guardSpan: a.span, fromGuard: a.injected, confidence: c)
        }
    }
    func follow(_ d: [DraftFinding]) -> FollowUp? { chooseFollowUp(d.map { FollowUpInput(guardState: $0.guardState, loc: $0.loc, finalClass: $0.finalClass, ask: $0.ask) }) }

    public func run(_ note0: String, _ ctx: ContextHeader, provider: InferenceProvider, company: [CompanyRule] = [], techAnswer: TechGuardAnswer? = nil, followUpAnswer: String? = nil, mode: InferenceMode = .preferOnDevice) async -> CaptureResult {
        let answer = techAnswer?.rawValue ?? followUpAnswer
        let note = answer.map { "\(note0)\nTech answer: \($0)" } ?? note0
        let g = applyTechAnswer(guardr.run(note0), techAnswer)
        let p = prompts.build(note, ctx, company: company, guardResult: g)
        if p.budget.status != "OK" { let d = finalize(note, false, [], g); return CaptureResult(note: note, prompt: p, inference: nil, schemaValid: false, parseErrors: [], rawText: "", guardResult: g, findings: d, followUp: follow(d), status: p.budget.status == "SPLIT_NOTE" ? "SPLIT_NOTE" : "ERROR", error: p.budget.status) }
        do {
            let inf = try await provider.structure(prompt: p.text, note: note, mode: mode)
            let r = parser.parse(inf.json); let d = finalize(note, r.ok, r.findings, g)
            return CaptureResult(note: note, prompt: p, inference: inf, schemaValid: r.ok, parseErrors: r.errors, rawText: inf.json, guardResult: g, findings: d, followUp: follow(d), status: "OK", error: nil)
        } catch {
            let d = finalize(note, false, [], g)
            return CaptureResult(note: note, prompt: p, inference: nil, schemaValid: false, parseErrors: [], rawText: "", guardResult: g, findings: d, followUp: follow(d), status: "ERROR", error: "\(error)")
        }
    }
}
