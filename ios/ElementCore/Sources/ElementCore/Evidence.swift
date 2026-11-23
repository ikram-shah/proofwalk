import Foundation

public struct Measurement: Equatable { public let kind: String; public let value: Double
    public var json: JSON { .object([("kind", .string(kind)), ("value", .number(value))]) } }
public struct EvidenceParse { public let measurements: [Measurement]; public let location: String?; public let tokens: [String] }

/// Deterministic parse that runs on every keystroke (evidence.json algorithm).
public final class EvidenceParser {
    struct M { let kind: String; let factor: Double; let res: [NSRegularExpression] }
    let measures: [M]; let locations: [NSRegularExpression]; public let text: TextNorm
    public init(_ spec: Spec) {
        text = TextNorm(spec)
        measures = spec.evidence["measures"]!.arr!.map { m in M(kind: m["kind"]!.str!, factor: m["factor"]!.num!, res: m["patterns"]!.strings.map { try! NSRegularExpression(pattern: $0) }) }
        locations = spec.evidence["locations"]!.strings.map { try! NSRegularExpression(pattern: $0) }
    }
    public func parse(_ note: String) -> EvidenceParse {
        let norm = text.preNormalize(note)
        let t = NSMutableString(string: norm)
        var out: [Measurement] = []
        for m in measures {
            for re in m.res {
                let hits = re.matches(in: t as String, range: NSRange(location: 0, length: t.length))
                for h in hits { out.append(Measurement(kind: m.kind, value: round4((Double(t.substring(with: h.range(at: 1))) ?? 0) * m.factor))) }
                for h in hits { t.replaceCharacters(in: h.range, with: String(repeating: " ", count: h.range.length)) }
            }
        }
        var locs: [(start: Int, len: Int, text: String)] = []
        let ts = t as String
        for re in locations { for h in re.matches(in: ts, range: NSRange(location: 0, length: t.length)) { locs.append((h.range.location, h.range.length, t.substring(with: h.range).trimmingCharacters(in: .whitespaces))) } }
        locs = locs.enumerated().sorted { a, b in a.element.start != b.element.start ? a.element.start < b.element.start : (a.element.len != b.element.len ? a.element.len > b.element.len : a.offset < b.offset) }.map { $0.element }
        var kept: [String] = []; var end = -1
        for l in locs where l.start >= end { if !kept.contains(l.text) { kept.append(l.text) }; end = l.start + l.len }
        return EvidenceParse(measurements: out, location: kept.isEmpty ? nil : kept.joined(separator: ", "), tokens: TextNorm.rawTokens(norm))
    }
    public static func maxOf(_ ms: [Measurement], _ kind: String) -> Double? { ms.filter { $0.kind == kind }.map { $0.value }.max() }

    /// Is this checklist item present in the note (or attachments)?
    public func detect(_ d: Detect, _ ev: EvidenceParse, defectFound: Bool, attachments: [String]) -> Bool {
        var hit = false
        if d.defect && defectFound { hit = true }
        if d.location && ev.location != nil { hit = true }
        if let ms = d.measure, ev.measurements.contains(where: { ms.contains($0.kind) }) { hit = true }
        if let a = d.any, !text.findPositive(ev.tokens, a).isEmpty { hit = true }
        if let a = d.attachment, attachments.contains(a) { hit = true }
        if hit, let r = d.requireAny { hit = !text.findPositive(ev.tokens, r).isEmpty || (d.requireAttachment.map { attachments.contains($0) } ?? false) }
        return hit
    }
}
