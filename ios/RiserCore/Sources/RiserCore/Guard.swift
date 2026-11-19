import Foundation

public struct GuardSpan: Equatable { public let sentence: Int; public var state: String; public let subject, trigger: String; public let qualifier: String? }
public struct GuardResult: Equatable { public let state: String; public let spans: [GuardSpan] }

/// Deterministic three-state impairment guard (D4). The model can never lower its result.
public final class Guard {
    static let EXC = "<exc>"
    let text: TextNorm
    let severity: [String: Int]; let split: String; let negators, negSkip, exceptions, cats, nearMiss: [String]
    let subjects, states, quals: [String: [String]]
    public init(_ spec: Spec, text: TextNorm? = nil) {
        let g = spec.guardSpec
        self.text = text ?? TextNorm(spec)
        severity = Dictionary((g["severity"]?.obj ?? []).map { ($0.0, $0.1.int!) }, uniquingKeysWith: { a, _ in a })
        split = g["sentenceSplit"]!.str!; negators = g["negators"]!.strings; negSkip = g["negationSkip"]!.strings
        exceptions = g["exceptions"]!.strings; cats = g["categoryOrder"]!.strings; nearMiss = g["nearMiss"]!.strings
        func m(_ k: String) -> [String: [String]] { Dictionary((g[k]?.obj ?? []).map { ($0.0, $0.1.strings) }, uniquingKeysWith: { a, _ in a }) }
        subjects = m("subjects"); states = m("states"); quals = m("qualifiers")
    }

    func removeExceptions(_ toks: [String]) -> ([String], [String]) {
        var bind = toks, plain = toks
        while let m = TextNorm.findPhrases(bind, exceptions).first { bind = Array(bind[..<m.start]) + [Guard.EXC] + Array(bind[(m.start + m.len)...]) }
        while let m = TextNorm.findPhrases(plain, exceptions).first { plain = Array(plain[..<m.start]) + Array(plain[(m.start + m.len)...]) }
        return (bind, plain)
    }
    func negated(_ t: [String], _ i: Int) -> Bool {
        (i >= 1 && negators.contains(t[i - 1])) || (i >= 2 && negSkip.contains(t[i - 1]) && negators.contains(t[i - 2])) || (i >= 2 && t[i - 2] == "no" && t[i - 1] == "longer")
    }
    struct Subj { let m: PhraseMatch; let cat: String }
    func nearest(_ subs: [Subj], _ st: PhraseMatch) -> Subj? {
        var best: Subj?; var bk = (Int.max, 1, Int.max)
        for s in subs {
            let before = s.m.start + s.m.len <= st.start, after = s.m.start >= st.start + st.len
            if !before && !after { continue }
            let d = before ? st.start - (s.m.start + s.m.len) : s.m.start - (st.start + st.len)
            let k = (d, before ? 0 : 1, s.m.start)
            if k < bk { best = s; bk = k }
        }
        return best
    }

    public func sentence(_ sentence: String, _ index: Int) -> GuardSpan? {
        let (toks, plain) = removeExceptions(text.tokens(sentence))
        let near = TextNorm.findPhrases(toks, nearMiss)
        if let n = near.first {
            let all = TextNorm.findPhrases(toks, cats.flatMap { subjects[$0] ?? [] })
            if let s = all.first { return GuardSpan(sentence: index, state: "AMBIGUOUS", subject: s.phrase, trigger: n.phrase, qualifier: nil) }
        }
        var allSubjects: [Subj] = []
        for c in cats { for m in TextNorm.findPhrases(toks, subjects[c] ?? []) { allSubjects.append(Subj(m: m, cat: c)) } }
        if allSubjects.isEmpty { return nil }
        for m in TextNorm.findPhrases(toks, [Guard.EXC]) { allSubjects.append(Subj(m: m, cat: "exception")) }
        for c in cats {
            for st in TextNorm.findPhrases(toks, states[c] ?? []) where !negated(toks, st.start) {
                guard let n = nearest(allSubjects, st), n.cat == c else { continue }
                let q = TextNorm.findPhrases(plain, (quals["generic"] ?? []) + (quals[c] ?? [])).first { !negated(plain, $0.start) }
                return GuardSpan(sentence: index, state: q != nil ? "RESTORED_OR_TEST" : "ACTIVE", subject: n.m.phrase, trigger: st.phrase, qualifier: q?.phrase)
            }
        }
        return nil
    }

    public func run(_ note: String) -> GuardResult {
        let spans = TextNorm.splitSentences(text.preNormalize(note), split).enumerated().compactMap { sentence($0.element, $0.offset) }
        var state = "NONE"
        for s in spans where severity[s.state]! > severity[state]! { state = s.state }
        return GuardResult(state: state, spans: spans)
    }
    public func categoryOf(_ subject: String) -> String { subjects.first { $0.value.contains(subject) }?.key ?? "system" }
}
