import Foundation

public struct PhraseMatch: Equatable { public let start: Int; public let len: Int; public let phrase: String }

/// Normalization and tokenization shared by the evidence parser, cues and confidence. Works on Unicode scalars (same as JS for...of).
public final class TextNorm {
    let pre: [(String, String)]; let negators: Set<String>
    public init(_ spec: Spec) {
        pre = (spec.evidence["preReplace"]?.arr ?? []).map { ($0[0]!.str!, $0[1]!.str!) }
        negators = Set(spec.evidence["negators"]!.strings)
    }
    public func preNormalize(_ s: String) -> String { var t = s.lowercased(); for (f, to) in pre { t = t.replacingOccurrences(of: f, with: to) }; return t }

    static func isTok(_ u: Unicode.Scalar) -> Bool { ("a"..."z").contains(u) || ("0"..."9").contains(u) || u == "'" }
    public static func rawTokens(_ s: String) -> [String] {
        var out: [String] = []; var cur = String.UnicodeScalarView()
        func flush() { var t = String(cur); while t.hasPrefix("'") { t.removeFirst() }; while t.hasSuffix("'") { t.removeLast() }; if !t.isEmpty { out.append(t) }; cur = String.UnicodeScalarView() }
        for u in s.unicodeScalars { if isTok(u) { cur.append(u) } else { flush() } }
        flush(); return out
    }
    /// All occurrences of any phrase, ordered by start, then longer first, then phrase order.
    public static func findPhrases(_ toks: [String], _ phrases: [String]) -> [PhraseMatch] {
        var res: [(PhraseMatch, Int)] = []; var seq = 0
        for p in phrases {
            let pt = rawTokens(p)
            if pt.isEmpty || pt.count > toks.count { continue }
            for i in 0...(toks.count - pt.count) where Array(toks[i..<i + pt.count]) == pt { res.append((PhraseMatch(start: i, len: pt.count, phrase: p), seq)); seq += 1 }
        }
        return res.sorted { a, b in a.0.start != b.0.start ? a.0.start < b.0.start : (a.0.len != b.0.len ? a.0.len > b.0.len : a.1 < b.1) }.map { $0.0 }
    }
    /// A match is negated if one of the three tokens before it is a negator.
    public func isNegated(_ toks: [String], _ start: Int) -> Bool {
        for k in 1...3 where start - k >= 0 && negators.contains(toks[start - k]) { return true }
        return false
    }
    public func findPositive(_ toks: [String], _ phrases: [String]) -> [PhraseMatch] { TextNorm.findPhrases(toks, phrases).filter { !isNegated(toks, $0.start) } }
}

/// Number to text, at most 4 decimals, no trailing zeros. Identical on every platform.
public func fmt(_ v: Double) -> String {
    let n = Int64((abs(v) * 10000).rounded())
    let sign = v < 0 && n > 0 ? "-" : ""
    let ip = n / 10000, fp = n % 10000
    if fp == 0 { return sign + String(ip) }
    var f = String(fp); while f.count < 4 { f = "0" + f }; while f.hasSuffix("0") { f.removeLast() }
    return sign + String(ip) + "." + f
}
public func round4(_ v: Double) -> Double { (v * 10000).rounded() / 10000 }
