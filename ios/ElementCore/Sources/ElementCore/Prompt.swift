import Foundation

public struct BudgetResult { public let status: String; public let total, card: Int; public let steps: [String]
    public var json: JSON { .object([("status", .string(status)), ("total", .number(Double(total))), ("card", .number(Double(card))), ("steps", .array(steps.map { .string($0) }))]) } }
public struct BuiltCallPrompt { public let text: String; public let card: Card; public let budget: BudgetResult; public let promptVersion: String }

/// Token budget and the on-device call prompt (budget.json).
public final class Prompts {
    let spec: Spec; let caller: Caller
    let bytesPerToken, contextWindow, outputTokens, schemaOverhead, capSystem, capCard, capNote: Int
    public init(_ caller: Caller) {
        self.caller = caller; spec = caller.spec; let b = spec.budget
        bytesPerToken = b["bytesPerToken"]!.int!; contextWindow = b["contextWindow"]!.int!; outputTokens = b["outputTokens"]!.int!; schemaOverhead = b["schemaOverhead"]!.int!
        capSystem = b["caps"]!["system"]!.int!; capCard = b["caps"]!["card"]!.int!; capNote = b["caps"]!["note"]!.int!
    }
    /// Conservative token estimate: ceil(UTF-8 bytes / 3).
    public func estimate(_ s: String) -> Int { (s.utf8.count + bytesPerToken - 1) / bytesPerToken }
    func total(_ system: Int, _ card: Int, _ note: Int) -> Int { system + card + note + schemaOverhead + outputTokens }
    func over(_ system: Int, _ card: Int, _ note: Int) -> Bool { card > capCard || total(system, card, note) > contextWindow }

    public func compactDefects(_ card: Card, _ note: String) -> Card {
        let p = spec.packs[card.pack]!; let ev = caller.parser.parse(note); let ids = card.defects.map { $0.id }
        var hit = Set(caller.matchDefects(p, ids, ev.tokens).map { $0.id })
        for id in ids { if let d = p.defect(id), !caller.text.findPositive(ev.tokens, d.cues.map { $0.phrase }).isEmpty { hit.insert(id) } }
        if hit.isEmpty { return card }
        var c = card; c.defects = card.defects.filter { hit.contains($0.id) }; return c
    }
    public func compactCells(_ card: Card, _ note: String) -> Card {
        let p = spec.packs[card.pack]!; let ev = caller.parser.parse(note); var c = card
        c.defects = card.defects.map { cd in
            let d = p.defect(cd.id)!
            let m = max(caller.measuredCs(p, d, ev.measurements)?.cs ?? 0, caller.cueCs(p, d, ev.tokens)?.cs ?? 0); let t = m == 0 ? 2 : m
            var x = cd; x.cells = cd.cells.filter { abs((Int($0.key) ?? 0) - t) <= 1 }; return x
        }
        return c
    }
    func fill(_ card: Card, _ note: String) -> String {
        spec.callTemplate.replacingFirst("{{CARD}}", caller.cards.text(card)).replacingFirst("{{NOTE}}", note)
    }
    public func build(_ card0: Card, _ note: String) -> BuiltCallPrompt {
        let system = estimate(spec.callTemplate.replacingFirst("{{CARD}}", "").replacingFirst("{{NOTE}}", ""))
        let noteT = estimate(note); var steps: [String] = []; var card = card0
        func res(_ status: String) -> BuiltCallPrompt {
            let c = estimate(caller.cards.text(card))
            return BuiltCallPrompt(text: status == "OK" ? fill(card, note) : "", card: card, budget: BudgetResult(status: status, total: total(system, c, noteT), card: c, steps: steps), promptVersion: spec.promptVersion)
        }
        if system > capSystem { return res("CONFIG_ERROR") }
        if noteT > capNote { return res("NOTE_TOO_LONG") }
        if over(system, estimate(caller.cards.text(card)), noteT) { card = compactDefects(card, note); steps.append("defects") }
        if over(system, estimate(caller.cards.text(card)), noteT) { card = compactCells(card, note); steps.append("cells") }
        if over(system, estimate(caller.cards.text(card)), noteT) { return res("CONFIG_ERROR") }
        return res("OK")
    }
}

extension String {
    func replacingFirst(_ target: String, _ with: String) -> String {
        guard let r = range(of: target) else { return self }
        return replacingCharacters(in: r, with: with)
    }
}
