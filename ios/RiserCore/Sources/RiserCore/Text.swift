import Foundation

public struct PhraseMatch: Equatable { public let start: Int; public let len: Int; public let phrase: String }

/// Normalization and tokenization shared by guard, confidence and prompt building. Works on Unicode scalars (same as JS for...of).
public final class TextNorm {
    let pre: [(String, String)]; let tokenMap: [String: String]
    public init(_ spec: Spec) {
        pre = (spec.guardSpec["preReplace"]?.arr ?? []).map { ($0[0]!.str!, $0[1]!.str!) }
        tokenMap = Dictionary((spec.guardSpec["tokenMap"]?.obj ?? []).map { ($0.0, $0.1.str!) }, uniquingKeysWith: { a, _ in a })
    }
    public func preNormalize(_ s: String) -> String { var t = s.lowercased(); for (f, to) in pre { t = t.replacingOccurrences(of: f, with: to) }; return t }
    public func tokens(_ s: String) -> [String] { TextNorm.rawTokens(s).flatMap { tokenMap[$0].map { $0.components(separatedBy: " ") } ?? [$0] } }

    static func isTok(_ u: Unicode.Scalar) -> Bool { ("a"..."z").contains(u) || ("0"..."9").contains(u) || u == "'" }
    public static func rawTokens(_ s: String) -> [String] {
        var out: [String] = []; var cur = String.UnicodeScalarView()
        func flush() { var t = String(cur); while t.hasPrefix("'") { t.removeFirst() }; while t.hasSuffix("'") { t.removeLast() }; if !t.isEmpty { out.append(t) }; cur = String.UnicodeScalarView() }
        for u in s.unicodeScalars { if isTok(u) { cur.append(u) } else { flush() } }
        flush(); return out
    }
    public static func findPhrases(_ toks: [String], _ phrases: [String]) -> [PhraseMatch] {
        var res: [(PhraseMatch, Int)] = []; var seq = 0
        for p in phrases {
            let pt = p.components(separatedBy: " ")
            if pt.count > toks.count { continue }
            for i in 0...(toks.count - pt.count) where Array(toks[i..<i + pt.count]) == pt { res.append((PhraseMatch(start: i, len: pt.count, phrase: p), seq)); seq += 1 }
        }
        return res.sorted { a, b in a.0.start != b.0.start ? a.0.start < b.0.start : (a.0.len != b.0.len ? a.0.len > b.0.len : a.1 < b.1) }.map { $0.0 }
    }
    public static func splitSentences(_ s: String, _ chars: String) -> [String] {
        let set = Set(chars.unicodeScalars); var out: [String] = []; var cur = String.UnicodeScalarView()
        for u in s.unicodeScalars { if set.contains(u) { out.append(String(cur)); cur = String.UnicodeScalarView() } else { cur.append(u) } }
        out.append(String(cur)); return out
    }
}
