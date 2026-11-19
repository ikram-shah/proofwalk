import Foundation

public struct ContextHeader: Equatable { public let systemType, occupancyHazard, sprinklered: String; public init(_ s: String, _ o: String, _ p: String) { systemType = s; occupancyHazard = o; sprinklered = p } }
public struct CompanyRule: Equatable { public let id, component, pattern, correctedClass, ruleId, reason: String
    public init(id: String, component: String, pattern: String, correctedClass: String, ruleId: String, reason: String) { self.id = id; self.component = component; self.pattern = pattern; self.correctedClass = correctedClass; self.ruleId = ruleId; self.reason = reason } }
public struct Example { public let id, context, note: String; public let output: JSON }
public struct BuiltPrompt { public let text: String; public let budget: BudgetResult; public let matched: [String]; public let guardResult: GuardResult; public let ruleIds, fewshotIds, companyIds: [String]; public let promptVersion: String }

public final class PromptBuilder {
    let spec: Spec; let text: TextNorm; let guardr: Guard; let budget: Budget
    let keywords: [(String, [String])]; let catToComp: [String: String]
    public let examples: [Example]
    public init(_ spec: Spec, text: TextNorm, guardr: Guard, budget: Budget) {
        self.spec = spec; self.text = text; self.guardr = guardr; self.budget = budget
        keywords = (spec.components["keywords"]?.obj ?? []).map { ($0.0, $0.1.strings) }
        catToComp = Dictionary((spec.components["guardCategoryToComponent"]?.obj ?? []).map { ($0.0, $0.1.str!) }, uniquingKeysWith: { a, _ in a })
        examples = (spec.fewshot["examples"]?.arr ?? []).map { Example(id: $0["id"]!.str!, context: $0["context"]!.str!, note: $0["note"]!.str!, output: $0["output"]!) }
    }
    public func matchComponents(_ note: String, _ g: GuardResult? = nil) -> [String] {
        let toks = text.tokens(text.preNormalize(note)); var set = Set<String>()
        for (c, kw) in keywords where !TextNorm.findPhrases(toks, kw).isEmpty { set.insert(c) }
        for s in g?.spans ?? [] { if let c = catToComp[guardr.categoryOf(s.subject)] { set.insert(c) } }
        return keywords.map { $0.0 }.filter { set.contains($0) }
    }
    public func contextLine(_ c: ContextHeader) -> String {
        var hz = c.occupancyHazard
        if let r = hz.range(of: "_") { hz.replaceSubrange(r, with: " hazard ") }
        if hz == "light" || hz == "storage" { hz += " hazard" }
        if !hz.contains("hazard") { hz += " hazard" }
        return "\(c.systemType) system, \(hz), \(c.sprinklered == "full" ? "fully" : "partially") sprinklered"
    }
    public func exampleText(_ e: Example) -> String { "NOTE: \(e.note)\nCONTEXT: \(e.context)\nJSON: \(e.output)" }
    public func companyRuleLine(_ r: CompanyRule) -> String { "- \"\(r.pattern)\" -> \(r.ruleId) (\(r.correctedClass)): \(r.reason)" }
    func rank<T>(_ items: [T], _ comps: (T) -> [String], _ matched: [String]) -> [T] {
        items.enumerated().map { (i: $0.offset, t: $0.element, s: Set(comps($0.element)).filter { matched.contains($0) }.count) }
            .sorted { $0.s != $1.s ? $0.s > $1.s : $0.i < $1.i }.map { $0.t }
    }
    static func replaceFirst(_ s: String, _ token: String, _ with: String) -> String {
        guard let r = s.range(of: token) else { return s }; var t = s; t.replaceSubrange(r, with: with); return t
    }
    /// Assemble the on-device structuring prompt within the token budget (sections 5.2, 7.5).
    public func build(_ note: String, _ ctx: ContextHeader, company: [CompanyRule] = [], guardResult: GuardResult? = nil) -> BuiltPrompt {
        let g = guardResult ?? guardr.run(note)
        let matched = matchComponents(note, g)
        let ex = rank(examples, { e in let f = e.output["f"]?.arr ?? []; return f.isEmpty ? ["other"] : f.map { $0["comp"]!.str! } }, matched)
        let comp = rank(company, { [$0.component] }, matched)
        let ctxText = contextLine(ctx)
        let system = spec.structureTemplate.components(separatedBy: "RULES (id|class")[0]
        let plan = budget.plan(BudgetInput(system: budget.estimate(system), context: budget.estimate(ctxText), note: budget.estimate(note),
            rules: spec.rules.map { BudgetRule(tokens: budget.estimate($0.compact + "\n"), component: $0.component, cls: $0.cls) },
            company: comp.map { budget.estimate(companyRuleLine($0) + "\n") }, fewshot: ex.map { budget.estimate(exampleText($0) + "\n") }, matchedComponents: matched))
        let keptRules = plan.rulesKept.map { spec.rules[$0] }, keptCompany = Array(comp.prefix(plan.companyKept)), keptEx = Array(ex.prefix(plan.fewshotKept))
        var t = PromptBuilder.replaceFirst(spec.structureTemplate, "{{RULES}}", keptRules.map { $0.compact }.joined(separator: "\n"))
        t = PromptBuilder.replaceFirst(t, "{{COMPANY_RULES}}", keptCompany.isEmpty ? "" : "COMPANY RULES (a senior tech set these; follow them):\n" + keptCompany.map(companyRuleLine).joined(separator: "\n"))
        t = PromptBuilder.replaceFirst(t, "{{FEWSHOT}}", keptEx.map(exampleText).joined(separator: "\n"))
        t = PromptBuilder.replaceFirst(t, "{{CONTEXT}}", ctxText)
        t = PromptBuilder.replaceFirst(t, "{{NOTE}}", note)
        return BuiltPrompt(text: t, budget: plan, matched: matched, guardResult: g, ruleIds: keptRules.map { $0.id }, fewshotIds: keptEx.map { $0.id }, companyIds: keptCompany.map { $0.id }, promptVersion: spec.promptVersion)
    }
    /// Split a note at sentence boundaries into parts that each fit maxTokens.
    public func splitNote(_ note: String, maxTokens: Int = 400) -> [String] {
        var parts: [String] = []; var cur = String.UnicodeScalarView()
        for u in note.unicodeScalars { cur.append(u); if ".;!?\n".unicodeScalars.contains(u) { parts.append(String(cur)); cur = String.UnicodeScalarView() } }
        parts.append(String(cur))
        let trimmed = parts.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        var out: [String] = []; var c = ""
        for p in trimmed { let next = c.isEmpty ? p : c + " " + p; if !c.isEmpty && budget.estimate(next) > maxTokens { out.append(c); c = p } else { c = next } }
        if !c.isEmpty { out.append(c) }
        return out
    }
}
