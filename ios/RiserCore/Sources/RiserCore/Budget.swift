import Foundation

public struct BudgetRule { public let tokens: Int; public let component, cls: String; public init(tokens: Int, component: String, cls: String) { self.tokens = tokens; self.component = component; self.cls = cls } }
public struct BudgetInput { public let system, context, note: Int; public let rules: [BudgetRule]; public let company, fewshot: [Int]; public let matchedComponents: [String]
    public init(system: Int, context: Int, note: Int, rules: [BudgetRule], company: [Int], fewshot: [Int], matchedComponents: [String]) { self.system = system; self.context = context; self.note = note; self.rules = rules; self.company = company; self.fewshot = fewshot; self.matchedComponents = matchedComponents } }
public struct BudgetResult: Equatable { public let status: String; public let total: Int; public let steps: [String]; public let rulesKept: [Int]; public let companyKept, fewshotKept: Int }

/// Token budget with the trim order of section 7.5.
public final class Budget {
    let bpt, window, output, overhead: Int; let caps, initial, trimmed: [String: Int]
    public init(_ spec: Spec) {
        let b = spec.budget
        bpt = b["bytesPerToken"]!.int!; window = b["contextWindow"]!.int!; output = b["outputTokens"]!.int!; overhead = b["schemaOverhead"]!.int!
        func m(_ k: String) -> [String: Int] { Dictionary((b[k]?.obj ?? []).map { ($0.0, $0.1.int!) }, uniquingKeysWith: { a, _ in a }) }
        caps = m("caps"); initial = m("initial"); trimmed = m("trimmed")
    }
    public func estimate(_ s: String) -> Int { (s.utf8.count + bpt - 1) / bpt }
    public func plan(_ i: BudgetInput) -> BudgetResult {
        var fewshot = Array(i.fewshot.prefix(initial["fewshot"]!)), company = Array(i.company.prefix(initial["company"]!)), kept = Array(i.rules.indices)
        var steps: [String] = []
        func rsum() -> Int { kept.reduce(0) { $0 + i.rules[$1].tokens } }
        func total() -> Int { i.system + rsum() + company.reduce(0, +) + fewshot.reduce(0, +) + i.context + i.note + overhead + output }
        func over() -> Bool { total() > window }
        func res(_ s: String) -> BudgetResult { BudgetResult(status: s, total: total(), steps: steps, rulesKept: kept, companyKept: company.count, fewshotKept: fewshot.count) }
        if i.system > caps["system"]! || i.context > caps["context"]! { return res("CONFIG_ERROR") }
        if over() || fewshot.reduce(0, +) > caps["fewshot"]! { let n = min(fewshot.count, trimmed["fewshot"]!); if n < fewshot.count { fewshot = Array(fewshot.prefix(n)); steps.append("fewshot") } }
        if over() || company.reduce(0, +) > caps["company"]! { let n = min(company.count, trimmed["company"]!); if n < company.count { company = Array(company.prefix(n)); steps.append("company") } }
        if over() || rsum() > caps["rules"]! {
            let k = kept.filter { i.matchedComponents.contains(i.rules[$0].component) || i.rules[$0].cls == "impairment" }
            if k.count < kept.count { kept = k; steps.append("rules") }
        }
        if i.note > caps["note"]! || over() { steps.append("split"); return res("SPLIT_NOTE") }
        return res("OK")
    }
}
