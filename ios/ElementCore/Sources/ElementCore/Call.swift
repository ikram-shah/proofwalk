import Foundation

public struct DefectHit { public let id: String; public let hits, first: Int }
public struct Floor: Equatable { public let cs: Int; public let why: String
    public var json: JSON { .object([("cs", .number(Double(cs))), ("why", .string(why))]) } }
/// cut: the answer was cut off and only d/cs were salvaged; it fails the schemaValid confidence check.
public struct ModelCall: Equatable { public let d: String; public let cs: Int; public let q: Double?; public let m: [Int]; public let v: String?; public let loc: String?; public let cut: Bool
    public init(d: String, cs: Int, q: Double?, m: [Int], v: String? = nil, loc: String? = nil, cut: Bool = false) { self.d = d; self.cs = cs; self.q = q; self.m = m; self.v = v; self.loc = loc; self.cut = cut }
    public var json: JSON {
        var o: [(String, JSON)] = [("d", .string(d)), ("cs", .number(Double(cs))), ("q", q.map { .number($0) } ?? .null), ("m", .array(m.map { .number(Double($0)) }))]
        if let v = v { o.append(("v", .string(v))) }
        if let l = loc { o.append(("loc", .string(l))) }
        if cut { o.append(("cut", .bool(true))) }
        return .object(o)
    } }
public struct MeasuredFloor { public let cs: Int; public let why: String; public let complete: Bool; public let edge: Bool
    public var floor: Floor { Floor(cs: cs, why: why) } }
public struct ChecklistItem: Equatable { public let id: Int; public let key, label: String; public let present: Bool; public let reason: String
    public var json: JSON { .object([("id", .number(Double(id))), ("key", .string(key)), ("label", .string(label)), ("present", .bool(present)), ("reason", .string(reason))]) } }
public struct Change: Equatable { public let status: String; public let fromCs, year: Int?; public let text: String
    public var json: JSON { .object([("status", .string(status)), ("fromCs", fromCs.map { .number(Double($0)) } ?? .null), ("year", year.map { .number(Double($0)) } ?? .null), ("text", .string(text))]) } }
public struct ConfidenceResult: Equatable { public let checks: [(String, Bool)]; public let failed: Int; public let label: String
    public static func == (a: ConfidenceResult, b: ConfidenceResult) -> Bool { a.label == b.label && a.failed == b.failed }
    public var json: JSON { .object([("checks", .object(checks.map { ($0.0, .bool($0.1)) })), ("failed", .number(Double(failed))), ("label", .string(label))]) } }

public struct CallResult {
    public let defect, defectName: String?; public let cs: Int?; public let csLabel: String?; public let q: Double?; public let qSource: String?; public let unit: String
    public let modelCs: Int?; public let measured, cue: Floor?; public let raised, lowered: Bool; public let reasons: [String]
    public let location: String?; public let measurements: [Measurement]
    public let checklist: [ChecklistItem]; public let primary: Int?; public let change: Change; public let critical: Bool; public let confidence: ConfidenceResult; public let ask: String?
    public var json: JSON {
        func s(_ v: String?) -> JSON { v.map { .string($0) } ?? .null }
        func i(_ v: Int?) -> JSON { v.map { .number(Double($0)) } ?? .null }
        return .object([("defect", s(defect)), ("defectName", s(defectName)), ("cs", i(cs)), ("csLabel", s(csLabel)), ("q", q.map { .number($0) } ?? .null), ("qSource", s(qSource)), ("unit", .string(unit)),
                        ("modelCs", i(modelCs)), ("measured", measured?.json ?? .null), ("cue", cue?.json ?? .null), ("raised", .bool(raised)), ("lowered", .bool(lowered)), ("reasons", .array(reasons.map { .string($0) })),
                        ("location", s(location)), ("measurements", .array(measurements.map { $0.json })), ("checklist", .array(checklist.map { $0.json })), ("primary", i(primary)),
                        ("change", change.json), ("critical", .bool(critical)), ("confidence", confidence.json), ("ask", s(ask))])
    }
}

/// The element call engine: evidence, thresholds, guard, checklist, change flag and confidence, all in code.
/// Mirrors web/core/src/call.ts line for line; the shared golden vectors check both.
public final class Caller {
    public let spec: Spec; public let parser: EvidenceParser; public let cards: Cards
    let hedgeChars, hedgeWords, hedgePrefixes: [String]; let defaultCs: Int
    let plain, noLower, sameAsLast, worseWords, noAccessWords: [String]; let kindAfter, kindBefore: [String: String]
    public static let noDefectAsk = "I didn't catch a defect. What did you see?"
    public static let anythingElseAsk = "Anything else on this part, or is it all clear?"
    public init(_ spec: Spec) {
        self.spec = spec; parser = EvidenceParser(spec); cards = Cards(spec)
        let h = spec.confidence["hedges"]!
        hedgeChars = h["chars"]!.strings; hedgeWords = h["words"]!.strings; hedgePrefixes = h["prefixes"]!.strings; defaultCs = spec.mock["defaultCs"]!.int!
        let sc = spec.evidence["scan"]!
        plain = sc["plain"]!.strings; noLower = sc["noLower"]!.strings; sameAsLast = sc["sameAsLast"]!.strings; worseWords = sc["worseWords"]!.strings; noAccessWords = sc["noAccess"]!.strings
        func dict(_ k: String) -> [String: String] { Dictionary((sc[k]?.obj ?? []).map { ($0.0, $0.1.str ?? "") }, uniquingKeysWith: { a, _ in a }) }
        kindAfter = dict("kindAfter"); kindBefore = dict("kindBefore")
    }
    var text: TextNorm { parser.text }

    /// Code defect match among the given defects: most non-negated keyword hits, then earliest, then card order.
    public func matchDefects(_ p: RulePack, _ ids: [String], _ tokens: [String], _ breaks: [Int] = []) -> [DefectHit] {
        var out: [(DefectHit, Int)] = []
        for (order, id) in ids.enumerated() {
            guard let d = p.defect(id) else { continue }
            let ms = text.findPositive(tokens, d.keywords, breaks)
            if !ms.isEmpty { out.append((DefectHit(id: id, hits: ms.count, first: ms[0].start), order)) }
        }
        return out.sorted { a, b in a.0.hits != b.0.hits ? a.0.hits > b.0.hits : (a.0.first != b.0.first ? a.0.first < b.0.first : a.1 < b.1) }.map { $0.0 }
    }

    /// CS from the card's measurement bands for one defect (largest value per kind), counting only numbers near this defect.
    /// complete = every band kind has a clean, labelled reading; edge = a reading within 10% of a band edge.
    public func measuredCs(_ p: RulePack, _ d: Defect, _ ms: [Measurement], near: (Measurement) -> Bool = { _ in true }, nearIds: ((Measurement) -> [String])? = nil) -> MeasuredFloor? {
        var best: (cs: Int, why: String)?
        var complete = !d.measure.isEmpty, edge = false
        for m in d.measure {
            var v: Double?; var flag = ""; var clean = false
            for x in ms {
                if !near(x) || x.flag.contains("earlier reading") { continue }
                var ok = x.kind == m.kind
                if !ok && x.kind == "width" && m.kind == "diameter" && !d.measure.contains(where: { $0.kind == "width" }) { ok = true }
                if !ok && x.kind == "size" && m.kind == "width" && x.value <= 0.5 { ok = true }
                if !ok && x.kind == "size" && m.kind == "diameter" { ok = true }
                if !ok { continue }
                let byWord = x.kind == "size" && (nearIds?(x) ?? []).contains(d.id)
                let f = x.kind == "size" && !byWord ? (x.flag.isEmpty ? "" : x.flag + ", ") + "size read as " + m.kind : x.flag
                if f.isEmpty { clean = true }
                if v == nil || x.value > v! { v = x.value; flag = f }
            }
            guard let vv = v else { complete = false; continue }
            if !clean { complete = false }
            var cs = m.bands.last!.cs
            for b in m.bands {
                if let x = b.below, vv < x { cs = b.cs; break }
                if let x = b.atMost, vv <= x { cs = b.cs; break }
            }
            let u = UNITS[m.kind] ?? ""
            let why = "\(m.kind) \(fmt(vv))\(u == "%" ? "%" : " " + u)\(flag.isEmpty ? "" : " (" + flag + ")") → \(p.levelName(cs))"
            if best == nil || cs > best!.cs { best = (cs, why) }
            for b in m.bands { if let e = b.below ?? b.atMost, abs(vv - e) <= 0.1 * e + 1e-9 { edge = true } }
        }
        return best.map { MeasuredFloor(cs: $0.cs, why: $0.why, complete: complete, edge: edge) }
    }

    /// Severity-word floor: highest non-negated cue of the defect and the pack.
    public func cueCs(_ p: RulePack, _ d: Defect?, _ tokens: [String], _ breaks: [Int] = []) -> Floor? {
        var best: Floor?
        for c in (d?.cues ?? []) + p.cues where !text.findPositive(tokens, [c.phrase], breaks).isEmpty && (best == nil || c.cs > best!.cs) { best = Floor(cs: c.cs, why: "\"\(c.phrase)\" → \(p.levelName(c.cs))") }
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

    /// Card defects each number belongs to, by token index: the closest positive defect word (before it within 12 words,
    /// or after within 4). [] = no defect word near.
    func nearOf(_ p: RulePack, _ ids: [String], _ ev: EvidenceParse, _ br: [Int]) -> [Int: [String]] {
        var hits: [(id: String, at: Int)] = []
        for id in ids { if let d = p.defect(id) { for m in text.findPositive(ev.tokens, d.keywords, br) { hits.append((id, m.start)) } } }
        var out: [Int: [String]] = [:]
        for x in ev.measurements {
            var best = Double.infinity; var set: [String] = []
            for h in hits {
                let dist: Double = h.at <= x.tok ? Double(x.tok - h.at) : (h.at - x.tok <= 4 ? Double((h.at - x.tok) * 3) : .infinity)
                if dist > 12 { continue }
                if dist < best { best = dist; set = [h.id] } else if dist == best && !set.contains(h.id) { set.append(h.id) }
            }
            out[x.tok] = set
        }
        return out
    }

    /// Is the text (model's loc or v) in the note? Case and spacing ignored; numbers must match whole.
    public static func inNote(_ note: String, _ t: String?) -> Bool {
        guard let t = t else { return false }
        func n(_ s: String) -> String { " " + RX.replace(s.lowercased(), "\\s+", template: " ").trimmingCharacters(in: .whitespacesAndNewlines) + " " }
        let a = n(note) as NSString; let b = n(t).trimmingCharacters(in: .whitespacesAndNewlines)
        let bl = (b as NSString).length
        if b.isEmpty || bl > 80 { return false }
        let r = a.range(of: b)
        if r.location == NSNotFound { return false }
        let i = r.location
        let prev = i > 0 ? a.substring(with: NSRange(location: i - 1, length: 1)) : ""
        let next = i + bl < a.length ? a.substring(with: NSRange(location: i + bl, length: 1)) : ""
        if !RX.test("[0-9.]", prev) || !RX.test("^[0-9.]", b) { return !RX.test("[0-9]", next) || !RX.test("[0-9]$", b) }
        return false
    }

    struct F { let d: Defect; let measured: MeasuredFloor?; let cue: Floor?; let cs: Int }

    /// One element call from a note. Pure and deterministic: the model output (if any) is an input.
    /// Floors from measured numbers and severity words for every defect the note names (the model can raise a call, never lower it);
    /// a complete, labelled measurement settles a band-rated defect (code may lower CS3 to CS2, as CHECK);
    /// "?" or an unsupported "0" from the model gives no rating and asks what the inspector saw.
    public func call(_ card: Card, _ note: String, _ model: ModelCall?, attachments: [String] = []) -> CallResult {
        let p = spec.packs[card.pack]!; var ev = parser.parse(note); let ev0 = ev
        let cardIds = card.defects.map { $0.id }
        // A negator reaches one defect word: in "no cracks no spalls delam", delam is not ruled out ("no rust or section loss" still is).
        var br = ev.breaks
        for x in p.defects { for m in TextNorm.findPhrases(ev.tokens, x.keywords) {
            let after = m.start + m.len
            if after < ev.tokens.count && !["or", "nor"].contains(ev.tokens[after]) && !br.contains(after) { br.append(after) }
        } }
        let modelDefect = model.flatMap { cardIds.contains($0.d) ? $0.d : nil }
        let hits = matchDefects(p, cardIds, ev.tokens, br)
        let near = nearOf(p, cardIds, ev, br)
        let nearIds: (Measurement) -> [String] = { near[$0.tok] ?? [] }
        func floorOf(_ id: String) -> F {
            let d = p.defect(id)!
            let measured = measuredCs(p, d, ev0.measurements, near: { let s = nearIds($0); return s.isEmpty || s.contains(id) }, nearIds: nearIds)
            let cue = cueCs(p, d, ev0.tokens, br)
            return F(d: d, measured: measured, cue: cue, cs: max(measured?.cs ?? 0, cue?.cs ?? 0))
        }
        // Defects the note names: positive keyword or severity word, plus the model's.
        var mentioned = hits.map { $0.id }
        for id in cardIds { if let d = p.defect(id), !mentioned.contains(id), !text.findPositive(ev.tokens, d.cues.map { $0.phrase }, br).isEmpty { mentioned.append(id) } }
        if let md = modelDefect, !mentioned.contains(md) { mentioned.append(md) }
        var reasons: [String] = []; var warn: [String] = []

        // The base defect: the model's, else the code's best keyword match. A worse defect the note also names wins.
        var defectId: String? = modelDefect ?? hits.first?.id ?? mentioned.first
        var f: F? = defectId.map { floorOf($0) }
        for id in mentioned where id != defectId {
            let o = floorOf(id)
            let base = f.map { max($0.cs, model != nil && defectId == modelDefect ? model!.cs : 0) } ?? 0
            if o.cs > base { if let ff = f { warn.append("\(o.d.name) → \(p.levelName(o.cs)) is worse than \(ff.d.name)") }; defectId = id; f = o }
        }
        let d = f?.d
        let measured = f?.measured
        let packCue = cueCs(p, nil, ev.tokens, br)
        let cue = f?.cue ?? packCue
        let fl = max(measured?.cs ?? 0, cue?.cs ?? 0); let floor: Int? = fl == 0 ? nil : fl

        // Clear element / no defect / unreadable.
        let clearHit = text.findPositive(ev.tokens, p.clearPhrases.filter { $0 != "no change" }, br).first
        let noChange = !TextNorm.findPhrases(ev.tokens, sameAsLast).isEmpty && text.findPositive(ev.tokens, worseWords, br).isEmpty
        let noAccess = !TextNorm.findPhrases(ev.tokens, noAccessWords).isEmpty
        let negated = cardIds.filter { id in p.defect(id).map { !text.findNegated(ev.tokens, $0.keywords, br).isEmpty } ?? false }
        let anyPositive = p.defects.contains { !text.findPositive(ev.tokens, $0.keywords, br).isEmpty }
        let readKinds = ["width", "depth", "diameter", "size", "pct"]
        let anyReading = ev.measurements.contains { readKinds.contains($0.kind) }
        let severe = !text.findPositive(ev.tokens, noLower, br).isEmpty
        // A clear needs a "no defects" phrase, or two or more card defects ruled out with nothing else named, measured or severe.
        let ruledOut = negated.count >= min(2, cardIds.count) && !anyPositive && !anyReading && !severe
        let supportsClear = d == nil && floor == nil && !noAccess && (clearHit != nil || ruledOut)
        let modelSaysNone = model != nil && (model!.d == "0" || model!.d == "?")
        let clear = supportsClear && (model == nil || (model!.d != "?" && model!.cs == 1))
        let last = card.last
        let sameAsLast = noChange && last != nil && !noAccess && !ev.measurements.contains { readKinds.contains($0.kind) && !$0.flag.contains("earlier reading") }
        var cs: Int?
        var lowered = false
        if clear { cs = 1 }
        else if d == nil {
            if sameAsLast { cs = last!.cs; warn.append("\"no change\" → \(p.levelName(last!.cs)) as in \(last!.year)") }
            else { cs = cue?.cs }
        }
        else if let m = model, modelDefect == d!.id {
            cs = max(m.cs, floor ?? 0)
            // A complete, labelled reading settles a band-rated defect, but only CS3 → CS2, never near a band edge,
            // never below any floor in the note, never with a hedge or a severity word the rules don't list.
            let allFloors = max(0, mentioned.map { floorOf($0).cs }.max() ?? 0, packCue?.cs ?? 0)
            func kindWords(_ m: [String: String]) -> [String] { m.keys.filter { m[$0] != "other" } }
            var known = Set(plain + kindWords(kindAfter) + kindWords(kindBefore))
            for w in (ev.location ?? "").components(separatedBy: CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyz0123456789'").inverted) { known.insert(w) }
            for k in d!.keywords { for w in k.components(separatedBy: " ") { known.insert(w) } }
            let plainOnly = ev.tokens.allSatisfy { RX.test("^\\d", $0) || known.contains($0) }
            // A crack width given in millimetres ("0.2 mm", "w=0.2mm"): models read the number as inches and rate it too high,
            // so code's converted reading settles it, at most from Poor, never below another floor in the note.
            func metricAt(_ tok: Int) -> Bool {
                var j = tok
                while j < ev.tokens.count && j < tok + 3 && RX.test("^\\d", ev.tokens[j]) { if RX.test("\\dmm$", ev.tokens[j]) { return true }; j += 1 }
                return j < ev.tokens.count && RX.test("^(mm|millimet)", ev.tokens[j])
            }
            let metricWidth = d!.measure.contains { $0.kind == "width" } && ev.measurements.contains { $0.kind == "width" && $0.flag.isEmpty && metricAt($0.tok) }
            if let me = measured, me.complete, !me.edge, metricWidth, m.cs <= 3, m.cs > me.cs, allFloors <= me.cs, !severe, !noChange {
                cs = me.cs; lowered = true
                warn.append("model said \(p.levelName(m.cs)), the width in mm, \(me.why.components(separatedBy: " → ")[0]), says \(p.levelName(me.cs))")
            }
            else if let me = measured, me.complete, !me.edge, m.cs == 3, me.cs <= 2, allFloors <= 2, !severe, !noChange, plainOnly {
                cs = 2; lowered = true
                warn.append("model said \(p.levelName(m.cs)), the measured \(me.why.components(separatedBy: " → ")[0]) says \(p.levelName(2))")
            }
        }
        else if let m = model, m.d != d!.id, !modelSaysNone, modelDefect != nil { cs = max(floor ?? 0, m.cs) }
        else { cs = floor ?? defaultCs }
        if model != nil && modelSaysNone, let dd = d { warn.append("model found no defect, the note names \(dd.name)") }
        // "Crack, no change" on a repeat visit keeps last cycle's state for the same defect.
        if let dd = d, sameAsLast, let c = cs, let l = last, c < l.cs, l.defect == nil || l.defect == dd.id { cs = l.cs; warn.append("\"no change\" → \(p.levelName(l.cs)) as in \(l.year)") }
        for x in ev.measurements where x.flag.contains("earlier reading") { reasons.append("earlier reading \(fmt(x.value)) not used for today's state") }
        let raised = model != nil && cs != nil && cs! > model!.cs && !modelSaysNone

        if let m = model { reasons.append(m.d == "?" ? "model could not read the note" : m.d == "0" ? "model → no defect" : "model → \(p.levelName(m.cs))") }
        if let x = measured { reasons.append(x.why) }
        if let x = cue { reasons.append(x.why) }
        if clear { reasons.append(clearHit.map { "\"\($0.phrase)\" → \(p.levelName(1)) (whole element)" } ?? "defects ruled out in the note → \(p.levelName(1)) (whole element)") }
        // Ruled-out severity words are shown, not silently dropped (they do not change the label).
        if let dd = d { for c in dd.cues where c.cs > (cs ?? 0) && !text.findNegated(ev.tokens, [c.phrase], br).isEmpty { reasons.append("\"\(c.phrase)\" is ruled out in the note") } }
        for c in p.cues where !text.findNegated(ev.tokens, [c.phrase], br).isEmpty { reasons.append("\"\(c.phrase)\" is ruled out in the note") }
        if clear && clearHit == nil { warn.append("only some defects are ruled out") }
        if model == nil, d != nil, floor == nil { reasons.append("no measurement or severity word → default \(p.levelName(cs!))") }
        reasons += warn
        let ask: String? = d == nil && cs == nil ? (negated.isEmpty ? Caller.noDefectAsk : Caller.anythingElseAsk) : nil
        // The model's location words count only when they are in the note.
        if ev.location == nil, let l = model?.loc, Caller.inNote(note, l) { ev = ev.with(location: l.trimmingCharacters(in: .whitespacesAndNewlines)) }
        if let v = model?.v, Caller.inNote(note, v) { reasons.append("model read \"\(v.trimmingCharacters(in: .whitespacesAndNewlines))\"") }

        // Quantity: a number in the note beats the model's.
        let unit = card.element.unit
        let qm = ev.measurements.first { $0.kind == Caller.qtyKind[unit] }
        let pct = d.flatMap { d in d.measure.contains { $0.kind == "pct" } ? nil : ev.measurements.first { $0.kind == "pct" } }
        var q: Double?; var qSource: String?
        if let qm = qm { q = qm.value; qSource = "note" }
        else if let pc = pct, card.element.totalQty > 0 { q = round4(card.element.totalQty * pc.value / 100); qSource = "note" }
        else if let m = model, let mq = m.q { q = mq; qSource = "model" }
        else if clear { q = card.element.totalQty; qSource = "card" }

        // Checklist: evidence the call depends on.
        var reasonOf: [Int: String] = [:]
        func add(_ ids: [Int], _ r: String) { for id in ids where reasonOf[id] == nil { reasonOf[id] = r } }
        if clear { /* nothing to prove for a clear element */ }
        else if let d = d, let c = cs {
            add(c >= 2 ? p.always : [p.always[0]], "always")
            add(d.evidence[String(c)] ?? [], "cs")
            if let l = card.last, c > l.cs { add(p.changeEvidence, "change") }
        } else { add(p.always, "always") }
        if let m = model { add(m.m.filter { id in p.evidence.contains { $0.id == id } }, "model") }
        // A size the code read as this defect's measurement counts for its checklist item too.
        if let dd = d {
            ev = ev.with(measurements: ev.measurements.map { x in
                if x.kind != "size" { return x }
                let s = nearIds(x)
                if !s.isEmpty && !s.contains(dd.id) { return x }
                if dd.measure.contains(where: { $0.kind == "width" }) && x.value <= 0.5 { return Measurement(kind: "width", value: x.value, tok: x.tok, flag: x.flag) }
                if dd.measure.contains(where: { $0.kind == "diameter" }) { return Measurement(kind: "diameter", value: x.value, tok: x.tok, flag: x.flag) }
                return x
            })
        }
        let evc = ev
        let checklist = p.evidence.filter { reasonOf[$0.id] != nil }.map { e in
            ChecklistItem(id: e.id, key: e.key, label: e.label, present: parser.detect(e.detect, evc, defectFound: d != nil, attachments: attachments), reason: reasonOf[e.id]!)
        }
        func missing(_ id: Int) -> Bool { checklist.contains { $0.id == id && !$0.present } }
        // No defect yet: naming it comes first. Otherwise the pack's priority order.
        let primary: Int? = d == nil && missing(p.always[0]) ? p.always[0] : p.priority.first(where: missing)

        let change: Change
        if let l = last {
            if cs == nil || cs! == l.cs { change = Change(status: "SAME", fromCs: l.cs, year: l.year, text: "Same as \(l.year) (\(p.levelName(l.cs))).") }
            else { change = Change(status: cs! > l.cs ? "UP" : "DOWN", fromCs: l.cs, year: l.year, text: "Changed since \(l.year): was \(p.levelName(l.cs)).") }
        } else { change = Change(status: "NEW", fromCs: nil, year: nil, text: "No call on record from last cycle.") }

        let critical = cs == 4 || !text.findPositive(ev.tokens, p.criticalCues, br).isEmpty || (card.element.fractureCritical && (cs ?? 0) >= 3)
        let thresholdAgrees = model != nil && !raised && !lowered && warn.isEmpty && (measured == nil || model!.cs == measured!.cs)
        let defectOnCard = (modelDefect != nil && modelDefect == d?.id) || (clear && model?.d == "0")
        let conf = confidence(schemaValid: model.map { !$0.cut } ?? false, defectOnCard: defectOnCard, evidenceComplete: checklist.allSatisfy { $0.present }, note: note, thresholdAgrees: thresholdAgrees, cs: cs, critical: critical)
        return CallResult(defect: d?.id, defectName: d?.name, cs: cs, csLabel: cs.map { p.levelName($0) }, q: q, qSource: qSource, unit: unit, modelCs: model?.cs, measured: measured?.floor, cue: cue,
                          raised: raised, lowered: lowered, reasons: reasons, location: ev.location, measurements: ev.measurements, checklist: checklist, primary: primary, change: change,
                          critical: critical, confidence: conf, ask: ask)
    }
}

/// The quantity chip after a rating ("40 sf"), or nil when it should not show. A quantity the model gave while the note's own
/// quantity is still missing is not shown: "span 2" or "pier 3" is a label, not 2 sf. Same rule as web/core quantityChip.
public func quantityChip(_ r: CallResult, note: String) -> String? {
    guard let q = r.q else { return nil }
    if r.qSource == "model" {
        if r.checklist.contains(where: { $0.key == "quantity" && !$0.present }) { return nil }
        let n = NSRegularExpression.escapedPattern(for: fmt(q))
        if note.range(of: #"\b(?:span|spans|pier|piers|bent|abutment|girder|beam|stringer|joint|bay|lane|panel|line|column|unit|no\.?|number|#)\s*"# + n + #"\b"#, options: [.regularExpression, .caseInsensitive]) != nil { return nil }
    }
    return "\(fmt(q)) \(r.unit)"
}
