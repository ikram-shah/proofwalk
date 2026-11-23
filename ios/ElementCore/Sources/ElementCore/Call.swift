import Foundation

public struct DefectHit { public let id: String; public let hits, first: Int }
public struct Floor: Equatable { public let cs: Int; public let why: String
    public var json: JSON { .object([("cs", .number(Double(cs))), ("why", .string(why))]) } }
public struct ModelCall: Equatable { public let d: String; public let cs: Int; public let q: Double?; public let m: [Int]
    public init(d: String, cs: Int, q: Double?, m: [Int]) { self.d = d; self.cs = cs; self.q = q; self.m = m }
    public var json: JSON { .object([("d", .string(d)), ("cs", .number(Double(cs))), ("q", q.map { .number($0) } ?? .null), ("m", .array(m.map { .number(Double($0)) }))]) } }
public struct ChecklistItem: Equatable { public let id: Int; public let key, label: String; public let present: Bool; public let reason: String
    public var json: JSON { .object([("id", .number(Double(id))), ("key", .string(key)), ("label", .string(label)), ("present", .bool(present)), ("reason", .string(reason))]) } }
public struct Change: Equatable { public let status: String; public let fromCs, year: Int?; public let text: String
    public var json: JSON { .object([("status", .string(status)), ("fromCs", fromCs.map { .number(Double($0)) } ?? .null), ("year", year.map { .number(Double($0)) } ?? .null), ("text", .string(text))]) } }
public struct ConfidenceResult: Equatable { public let checks: [(String, Bool)]; public let failed: Int; public let label: String
    public static func == (a: ConfidenceResult, b: ConfidenceResult) -> Bool { a.label == b.label && a.failed == b.failed }
    public var json: JSON { .object([("checks", .object(checks.map { ($0.0, .bool($0.1)) })), ("failed", .number(Double(failed))), ("label", .string(label))]) } }

public struct CallResult {
    public let defect, defectName: String?; public let cs: Int?; public let csLabel: String?; public let q: Double?; public let qSource: String?; public let unit: String
    public let modelCs: Int?; public let measured, cue: Floor?; public let raised: Bool; public let reasons: [String]
    public let location: String?; public let measurements: [Measurement]
    public let checklist: [ChecklistItem]; public let primary: Int?; public let change: Change; public let critical: Bool; public let confidence: ConfidenceResult
    public var json: JSON {
        func s(_ v: String?) -> JSON { v.map { .string($0) } ?? .null }
        func i(_ v: Int?) -> JSON { v.map { .number(Double($0)) } ?? .null }
        return .object([("defect", s(defect)), ("defectName", s(defectName)), ("cs", i(cs)), ("csLabel", s(csLabel)), ("q", q.map { .number($0) } ?? .null), ("qSource", s(qSource)), ("unit", .string(unit)),
                        ("modelCs", i(modelCs)), ("measured", measured?.json ?? .null), ("cue", cue?.json ?? .null), ("raised", .bool(raised)), ("reasons", .array(reasons.map { .string($0) })),
                        ("location", s(location)), ("measurements", .array(measurements.map { $0.json })), ("checklist", .array(checklist.map { $0.json })), ("primary", i(primary)),
                        ("change", change.json), ("critical", .bool(critical)), ("confidence", confidence.json)])
    }
}

/// The element call engine: evidence, thresholds, guard, checklist, change flag and confidence, all in code.
public final class Caller {
    public let spec: Spec; public let parser: EvidenceParser; public let cards: Cards
    let hedgeChars, hedgeWords, hedgePrefixes: [String]; let defaultCs: Int
    public init(_ spec: Spec) {
        self.spec = spec; parser = EvidenceParser(spec); cards = Cards(spec)
        let h = spec.confidence["hedges"]!
        hedgeChars = h["chars"]!.strings; hedgeWords = h["words"]!.strings; hedgePrefixes = h["prefixes"]!.strings; defaultCs = spec.mock["defaultCs"]!.int!
    }
    var text: TextNorm { parser.text }

    public func matchDefects(_ p: RulePack, _ ids: [String], _ tokens: [String]) -> [DefectHit] {
        var out: [(DefectHit, Int)] = []
        for (order, id) in ids.enumerated() {
            guard let d = p.defect(id) else { continue }
            let ms = text.findPositive(tokens, d.keywords)
            if !ms.isEmpty { out.append((DefectHit(id: id, hits: ms.count, first: ms[0].start), order)) }
        }
        return out.sorted { a, b in a.0.hits != b.0.hits ? a.0.hits > b.0.hits : (a.0.first != b.0.first ? a.0.first < b.0.first : a.1 < b.1) }.map { $0.0 }
    }
    public func measuredCs(_ p: RulePack, _ d: Defect, _ ms: [Measurement]) -> Floor? {
        var best: Floor?
        for m in d.measure {
            guard let v = EvidenceParser.maxOf(ms, m.kind) else { continue }
            var cs = m.bands.last!.cs
            for b in m.bands {
                if let x = b.below, v < x { cs = b.cs; break }
                if let x = b.atMost, v <= x { cs = b.cs; break }
            }
            let u = UNITS[m.kind] ?? ""
            if best == nil || cs > best!.cs { best = Floor(cs: cs, why: "\(m.kind) \(fmt(v))\(u == "%" ? "%" : " " + u) → \(p.levelName(cs))") }
        }
        return best
    }
    public func cueCs(_ p: RulePack, _ d: Defect?, _ tokens: [String]) -> Floor? {
        var best: Floor?
        for c in (d?.cues ?? []) + p.cues where !text.findPositive(tokens, [c.phrase]).isEmpty && (best == nil || c.cs > best!.cs) { best = Floor(cs: c.cs, why: "\"\(c.phrase)\" → \(p.levelName(c.cs))") }
        return best
    }
    public func hasHedge(_ note: String) -> Bool {
        let low = text.preNormalize(note)
        if hedgeChars.contains(where: { low.contains($0) }) { return true }
        let toks = TextNorm.rawTokens(low)
        if !TextNorm.findPhrases(toks, hedgeWords).isEmpty { return true }
        return toks.contains { t in hedgePrefixes.contains { t.hasPrefix($0) } }
    }
    public func confidence(schemaValid: Bool, defectOnCard: Bool, evidenceComplete: Bool, note: String, thresholdAgrees: Bool, cs: Int?, critical: Bool) -> ConfidenceResult {
        let checks: [(String, Bool)] = [("schemaValid", schemaValid), ("defectOnCard", defectOnCard), ("evidenceComplete", evidenceComplete), ("noHedge", !hasHedge(note)), ("thresholdAgrees", thresholdAgrees)]
        let failed = checks.filter { !$0.1 }.count
        let label: String
        if !schemaValid || failed >= 2 { label = "NEEDS_CALL" } else if failed == 1 || (cs ?? 0) >= 3 || critical { label = "CHECK" } else { label = "READY" }
        return ConfidenceResult(checks: checks, failed: failed, label: label)
    }

    static let qtyKind = ["sf": "area", "ft": "length", "each": "count"]

    /// Final CS = max(model CS, measured CS, cue floor): the model can raise a call, never lower it.
    public func call(_ card: Card, _ note: String, _ model: ModelCall?, attachments: [String] = []) -> CallResult {
        let p = spec.packs[card.pack]!; let ev = parser.parse(note)
        let cardIds = card.defects.map { $0.id }
        let modelDefect = model.flatMap { cardIds.contains($0.d) ? $0.d : nil }
        let code = matchDefects(p, cardIds, ev.tokens).first?.id
        let d = (modelDefect ?? code).flatMap { p.defect($0) }
        let measured = d.flatMap { measuredCs(p, $0, ev.measurements) }
        let cue = cueCs(p, d, ev.tokens)
        let fl = max(measured?.cs ?? 0, cue?.cs ?? 0); let floor: Int? = fl == 0 ? nil : fl
        // "No defects" on an element with no defect named: CS1, all of the element's quantity.
        let clearHits = d == nil && cue == nil && (model == nil || model!.cs == 1) ? text.findPositive(ev.tokens, p.clearPhrases) : []
        let clear = !clearHits.isEmpty
        let cs: Int?
        if clear { cs = 1 } else if d == nil { cs = cue?.cs } else if let m = model { cs = max(m.cs, floor ?? 0) } else { cs = floor ?? defaultCs }
        let raised = model != nil && cs != nil && cs! > model!.cs
        var reasons: [String] = []
        if let m = model { reasons.append("model → \(p.levelName(m.cs))") }
        if let x = measured { reasons.append(x.why) }
        if let x = cue { reasons.append(x.why) }
        if clear { reasons.append("\"\(clearHits[0].phrase)\" → \(p.levelName(1)) (whole element)") }
        if model == nil, d != nil, floor == nil { reasons.append("no measurement or severity word → default \(p.levelName(cs!))") }

        let unit = card.element.unit
        let qm = ev.measurements.first { $0.kind == Caller.qtyKind[unit] }
        let pct = d.flatMap { d in d.measure.contains { $0.kind == "pct" } ? nil : ev.measurements.first { $0.kind == "pct" } }
        var q: Double?; var qSource: String?
        if let qm = qm { q = qm.value; qSource = "note" }
        else if let pc = pct, card.element.totalQty > 0 { q = round4(card.element.totalQty * pc.value / 100); qSource = "note" }
        else if let m = model, let mq = m.q { q = mq; qSource = "model" }
        else if clear { q = card.element.totalQty; qSource = "card" }

        var reasonOf: [Int: String] = [:]
        func add(_ ids: [Int], _ r: String) { for id in ids where reasonOf[id] == nil { reasonOf[id] = r } }
        if clear { /* nothing to prove for a clear element */ }
        else if let d = d, let c = cs {
            add(c >= 2 ? p.always : [p.always[0]], "always")
            add(d.evidence[String(c)] ?? [], "cs")
            if let l = card.last, c > l.cs { add(p.changeEvidence, "change") }
        } else { add(p.always, "always") }
        if let m = model { add(m.m.filter { id in p.evidence.contains { $0.id == id } }, "model") }
        let checklist = p.evidence.filter { reasonOf[$0.id] != nil }.map { e in
            ChecklistItem(id: e.id, key: e.key, label: e.label, present: parser.detect(e.detect, ev, defectFound: d != nil, attachments: attachments), reason: reasonOf[e.id]!)
        }
        func missing(_ id: Int) -> Bool { checklist.contains { $0.id == id && !$0.present } }
        let primary: Int? = d == nil && missing(p.always[0]) ? p.always[0] : p.priority.first(where: missing)

        let change: Change
        if let l = card.last {
            if cs == nil || cs! == l.cs { change = Change(status: "SAME", fromCs: l.cs, year: l.year, text: "Same as \(l.year) (\(p.levelName(l.cs))).") }
            else { change = Change(status: cs! > l.cs ? "UP" : "DOWN", fromCs: l.cs, year: l.year, text: "Changed since \(l.year): was \(p.levelName(l.cs)).") }
        } else { change = Change(status: "NEW", fromCs: nil, year: nil, text: "No call on record from last cycle.") }

        let critical = cs == 4 || !text.findPositive(ev.tokens, p.criticalCues).isEmpty || (card.element.fractureCritical && (cs ?? 0) >= 3)
        let thresholdAgrees = model != nil && !raised && (measured == nil || model!.cs == measured!.cs)
        let conf = confidence(schemaValid: model != nil, defectOnCard: modelDefect != nil || (clear && model?.d == "0"), evidenceComplete: checklist.allSatisfy { $0.present }, note: note, thresholdAgrees: thresholdAgrees, cs: cs, critical: critical)
        return CallResult(defect: d?.id, defectName: d?.name, cs: cs, csLabel: cs.map { p.levelName($0) }, q: q, qSource: qSource, unit: unit, modelCs: model?.cs, measured: measured, cue: cue,
                          raised: raised, reasons: reasons, location: ev.location, measurements: ev.measurements, checklist: checklist, primary: primary, change: change, critical: critical, confidence: conf)
    }
}
