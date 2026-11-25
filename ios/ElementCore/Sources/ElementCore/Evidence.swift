import Foundation

public struct EvidenceParse {
    public let measurements: [Measurement]; public let location: String?; public let tokens: [String]; public let breaks: [Int]
    public init(measurements: [Measurement], location: String?, tokens: [String], breaks: [Int]) { self.measurements = measurements; self.location = location; self.tokens = tokens; self.breaks = breaks }
    func with(location: String? = nil, measurements: [Measurement]? = nil) -> EvidenceParse {
        EvidenceParse(measurements: measurements ?? self.measurements, location: location ?? self.location, tokens: tokens, breaks: breaks)
    }
}

/// Deterministic parse that runs on every keystroke (evidence.json algorithm, mirrored from web/core/src/evidence.ts).
public final class EvidenceParser {
    let locations: [NSRegularExpression]; public let text: TextNorm; public let scanner: NumberScanner
    public init(_ spec: Spec) {
        text = TextNorm(spec); scanner = NumberScanner(spec)
        locations = spec.evidence["locations"]!.strings.map { try! NSRegularExpression(pattern: $0) }
    }
    /// Lowercased note with preReplace and spoken numbers applied (the T of evidence.json).
    public func normalizeNote(_ note: String) -> String { scanner.spokenToDigits(text.preNormalize(note)) }
    public func parse(_ note: String) -> EvidenceParse {
        let t = normalizeNote(note); let ns = t as NSString
        let measurements = scanner.scanNumbers(t)
        var locs: [(start: Int, len: Int, text: String)] = []
        for re in locations { for h in re.matches(in: t, range: NSRange(location: 0, length: ns.length)) { locs.append((h.range.location, h.range.length, ns.substring(with: h.range).trimmingCharacters(in: .whitespacesAndNewlines))) } }
        locs = locs.enumerated().sorted { a, b in a.element.start != b.element.start ? a.element.start < b.element.start : (a.element.len != b.element.len ? a.element.len > b.element.len : a.offset < b.offset) }.map { $0.element }
        var kept: [String] = []; var end = -1
        for l in locs where l.start >= end { if !kept.contains(l.text) { kept.append(l.text) }; end = l.start + l.len }
        let ws = scanner.wordsOf(t)
        let breaks = ws.indices.filter { $0 > 0 && ws[$0].brk }
        return EvidenceParse(measurements: measurements, location: kept.isEmpty ? nil : kept.joined(separator: ", "), tokens: ws.map { $0.w }, breaks: breaks)
    }
    public static func maxOf(_ ms: [Measurement], _ kind: String) -> Double? { ms.filter { $0.kind == kind }.map { $0.value }.max() }

    /// Is this checklist item present in the note (or attachments)?
    public func detect(_ d: Detect, _ ev: EvidenceParse, defectFound: Bool, attachments: [String]) -> Bool {
        var hit = false
        if d.defect && defectFound { hit = true }
        if d.location && ev.location != nil { hit = true }
        if let ms = d.measure, ev.measurements.contains(where: { ms.contains($0.kind) }) { hit = true }
        if let a = d.any, !text.findPositive(ev.tokens, a, ev.breaks).isEmpty { hit = true }
        if let a = d.attachment, attachments.contains(a) { hit = true }
        if hit, let r = d.requireAny { hit = !text.findPositive(ev.tokens, r, ev.breaks).isEmpty || (d.requireAttachment.map { attachments.contains($0) } ?? false) }
        return hit
    }
}
