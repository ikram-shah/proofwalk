import Foundation

/// Regex helpers with JS semantics on UTF-16 offsets (NSString), so offsets match TypeScript.
final class RXCache: @unchecked Sendable {
    var cache: [String: NSRegularExpression] = [:]; let lock = NSLock()
    func get(_ p: String) -> NSRegularExpression {
        lock.lock(); defer { lock.unlock() }
        if let r = cache[p] { return r }
        let r = try! NSRegularExpression(pattern: p); cache[p] = r; return r
    }
}
enum RX {
    static let shared = RXCache()
    static func get(_ p: String) -> NSRegularExpression { shared.get(p) }
    static func all(_ p: String, _ s: String) -> [NSTextCheckingResult] { get(p).matches(in: s, range: NSRange(location: 0, length: (s as NSString).length)) }
    static func test(_ p: String, _ s: String) -> Bool { get(p).firstMatch(in: s, range: NSRange(location: 0, length: (s as NSString).length)) != nil }
    static func first(_ p: String, _ s: String) -> NSTextCheckingResult? { get(p).firstMatch(in: s, range: NSRange(location: 0, length: (s as NSString).length)) }
    /// String.replace(/p/g, fn): groups[0] is the whole match, nil for a group that did not take part.
    static func replace(_ s: String, _ p: String, _ f: ([String?]) -> String) -> String {
        let ns = s as NSString; var out = ""; var last = 0
        for m in all(p, s) {
            out += ns.substring(with: NSRange(location: last, length: m.range.location - last))
            var g: [String?] = []
            for i in 0..<m.numberOfRanges { let r = m.range(at: i); g.append(r.location == NSNotFound ? nil : ns.substring(with: r)) }
            out += f(g); last = m.range.location + m.range.length
        }
        return out + ns.substring(from: last)
    }
    static func replace(_ s: String, _ p: String, template: String) -> String {
        get(p).stringByReplacingMatches(in: s, range: NSRange(location: 0, length: (s as NSString).length), withTemplate: template)
    }
}

/// JS String(Number): integers without ".0", others shortest round-trip.
func jsNum(_ v: Double) -> String { v == v.rounded() && abs(v) < 1e15 ? String(Int64(v)) : String(v) }
func numOf(_ s: String) -> Double { Double(s.hasPrefix(".") ? "0" + s : s) ?? 0 }

public struct Measurement: Equatable {
    public let kind: String; public let value: Double; public let tok: Int; public let flag: String
    public init(kind: String, value: Double, tok: Int = 0, flag: String = "") { self.kind = kind; self.value = value; self.tok = tok; self.flag = flag }
    public var json: JSON { .object([("kind", .string(kind)), ("value", .number(value)), ("tok", .number(Double(tok))), ("flag", .string(flag))]) }
}

public struct Word { public let w: String; public let s: Int; public let e: Int; public let brk: Bool }

/// Number reader (evidence.json "scan"), mirrored from web/core/src/scan.ts. Finds every number in the note, its unit and
/// what it measures, and drops member sizes, lengths and spacings, negated numbers and earlier readings when a current one exists.
public final class NumberScanner {
    let words: [String: String]; let fractions: [(String, String)]; let units: [(String, String, Double)]
    let kindAfter, kindBefore: [String: String]; let members, skip, approx, more, less, past, pastNot, now, clauseWords, notPrep, locWords, bareNear: [String]
    let negators: [String]; let wordKeys: [String]

    public init(_ spec: Spec) {
        let s = spec.evidence["scan"]!
        func dict(_ k: String) -> [String: String] { Dictionary((s[k]?.obj ?? []).map { ($0.0, $0.1.str ?? "") }, uniquingKeysWith: { a, _ in a }) }
        words = dict("words"); wordKeys = (s["words"]?.obj ?? []).map { $0.0 }; kindAfter = dict("kindAfter"); kindBefore = dict("kindBefore")
        fractions = (s["fractions"]?.arr ?? []).map { ($0[0]!.str!, $0[1]!.str!) }
        units = (s["units"]?.arr ?? []).map { ($0[0]!.str!, $0[1]!.str!, $0[2]!.num!) }
        members = s["members"]!.strings; skip = s["skip"]!.strings; approx = s["approx"]!.strings; more = s["more"]!.strings; less = s["less"]!.strings
        past = s["past"]!.strings; pastNot = s["pastNot"]!.strings; now = s["now"]!.strings; clauseWords = s["clauseWords"]!.strings
        notPrep = s["notPrep"]!.strings; locWords = s["locWords"]!.strings; bareNear = s["bareNear"]!.strings
        negators = spec.evidence["negators"]!.strings
    }

    /// Spoken numbers to digits: "point oh six" → "0.06", "a sixteenth" → "1/16", "two inches" → "2 inches".
    public func spokenToDigits(_ t0: String) -> String {
        var t = t0
        let digit = "(?:oh|zero|one|two|three|four|five|six|seven|eight|nine)"
        func dg(_ w: String) -> String { w == "oh" ? "0" : (words[w] ?? "") }
        // "twenty-five" / "twenty five" is 25, before any single word is read.
        t = RX.replace(t, "\\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[\\s-]+(one|two|three|four|five|six|seven|eight|nine)\\b") { g in jsNum(numOf(words[g[1]!] ?? "0") + numOf(words[g[2]!] ?? "0")) }
        t = RX.replace(t, "\\b(?:(\\d+|\(digit))\\s+)?point((?:\\s+\(digit))+)\\b") { g in
            let ip = g[1]; let fr = g[2]!
            let i = ip == nil ? "0" : (RX.test("\\d", ip!) ? ip! : dg(ip!))
            return i + "." + fr.split(whereSeparator: { $0 == " " || $0 == "\t" || $0 == "\n" }).map { dg(String($0)) }.joined()
        }
        t = RX.replace(t, "\\bpoint\\s+(\\d+)\\b", template: "0.$1")
        t = RX.replace(t, "\\b(\\d+),(\\d{1,2})(?=\\s*(?:in\\b|inch|mm\\b|\"|%))", template: "$1.$2")
        for (k, v) in fractions { t = RX.replace(t, k, template: v) }
        let w = wordKeys.joined(separator: "|")
        t = RX.replace(t, "\\b(\(w))(?=\\s+(?:and a half|thousandths|hundredths|inch|inches|in\\b|mm\\b|millimeters?\\b|feet|foot|ft\\b|percent\\b|square|sq\\b|sf\\b|linear|lf\\b|places\\b|locations\\b|each\\b|ea\\b))") { g in words[g[1]!] ?? g[1]! }
        // "abutment one", "pier two": a number word right after a location word is a location number.
        t = RX.replace(t, "\\b(\(locWords.filter { $0 != "no" }.joined(separator: "|")))(s?\\s+)(\(w))\\b") { g in g[1]! + g[2]! + (words[g[3]!] ?? g[3]!) }
        t = RX.replace(t, "\\b(\\d+)\\s+(thousandths|hundredths)\\b(?:\\s+of\\s+an?\\s+inch|\\s+inch(?:es)?)?") { g in jsNum(numOf(g[1]!) / (g[2]! == "thousandths" ? 1000 : 100)) + " in" }
        t = RX.replace(t, "\\b(\\d+) and a half\\b") { g in jsNum(numOf(g[1]!) + 0.5) }
        return t
    }

    /// Word tokens with UTF-16 offsets, plus clause breaks: punctuation (not inside a number) and clause words.
    public func wordsOf(_ t: String) -> [Word] {
        let ns = t as NSString; var out: [Word] = []; var pending = false
        func ch(_ i: Int) -> String { i >= 0 && i < ns.length ? ns.substring(with: NSRange(location: i, length: 1)) : "" }
        for m in RX.all("[a-z0-9']+|[,;.:?!()]", t) {
            let s = m.range.location; let x = ns.substring(with: m.range)
            if RX.test("^[,;.:?!()]$", x) {
                let decimal = x == "." && RX.test("\\d", ch(s + 1))
                let thousands = x == "," && RX.test("\\d", ch(s - 1)) && RX.test("^\\d{3}\\b", ns.substring(from: s + 1))
                if !decimal && !thousands { pending = true }
                continue
            }
            var w = x; while w.hasPrefix("'") { w.removeFirst() }; while w.hasSuffix("'") { w.removeLast() }
            if w.isEmpty { continue }
            out.append(Word(w: w, s: s, e: s + m.range.length, brk: pending || clauseWords.contains(w)))
            pending = false
        }
        return out
    }

    struct Raw { var value: Double; var start: Int; var end: Int; var unit: String; var factor: Double; var kind: String; var assumed: Bool }

    func unitAfter(_ t: String, _ value: Double, _ start: Int, _ end: Int) -> Raw {
        let rest = (t as NSString).substring(from: end)
        for (pat, kind, factor) in units {
            guard let m = RX.first("^\\s*(?:" + pat + ")", rest) else { continue }
            if kind == "in" && RX.test("^\\s*in\\b", rest) {
                if let n = RX.first("^\\s*in\\s+([a-z]+)", rest) {
                    let next = (rest as NSString).substring(with: n.range(at: 1))
                    if notPrep.contains(next) && value == value.rounded() { continue } // "2 in span 3" is a count; "1.5 in span 3" is inches
                }
            }
            return Raw(value: value, start: start, end: end + m.range.length, unit: kind, factor: factor, kind: kind == "in" || kind == "mm" ? "in" : kind, assumed: false)
        }
        return Raw(value: value, start: start, end: end, unit: "", factor: 1, kind: "", assumed: false)
    }

    /// Scan a lowercased, normalized note. Output order = position in the note.
    public func scanNumbers(_ t: String) -> [Measurement] {
        let ns = t as NSString
        func sl(_ a: Int, _ b: Int) -> String { let a2 = max(0, min(a, ns.length)), b2 = max(a2, min(b, ns.length)); return ns.substring(with: NSRange(location: a2, length: b2 - a2)) }
        let ws = wordsOf(t)
        func wordAt(_ pos: Int) -> Int { var i = 0; while i < ws.count && ws[i].e <= pos { i += 1 }; return i }
        func wd(_ i: Int) -> Word? { i >= 0 && i < ws.count ? ws[i] : nil }
        var raws: [Raw] = []
        for m in RX.all("(\\d+)(?:-|\\s)(\\d+)/(\\d+)|(\\d+)/(\\d+)|(\\d*\\.\\d+|\\d+)", t) {
            let s = m.range.location
            func g(_ i: Int) -> String? { let r = m.range(at: i); return r.location == NSNotFound ? nil : ns.substring(with: r) }
            if s > 0 && RX.test("[a-z]", sl(s - 1, s)) {
                let two = sl(s - 2, s); let c = two.last.map { String($0) } ?? ""
                let prevOk = two.count < 2 || !RX.test("[a-z]", String(two.first!))
                if !(["w", "d", "x"].contains(c) && prevOk) { continue } // part of a word like "b2"
            }
            let whole = g(0)!
            var v: Double
            if let g1 = g(1) {
                let a = numOf(g1), b = numOf(g(2)!), c = numOf(g(3)!)
                let before = wd(wordAt(s) - 1)?.w ?? ""
                if [2.0, 4, 8, 16, 32, 64].contains(c) && b < c && !locWords.contains(before) && whole.contains("/") { v = a + b / c }
                else {
                    raws.append(unitAfter(t, a, s, s + (g1 as NSString).length))
                    let fs = s + (whole as NSString).range(of: g(2)! + "/" + g(3)!, options: .backwards).location
                    if c != 0 { raws.append(unitAfter(t, b / c, fs, s + m.range.length)) }
                    continue
                }
            } else if let g4 = g(4) { let a = numOf(g4), b = numOf(g(5)!); if b == 0 { continue }; v = a / b }
            else { v = numOf(g(6)!) }
            raws.append(unitAfter(t, v, s, s + m.range.length))
        }
        // Ranges and dimension strings share the last unit: "0.02-0.03 in", "8 x 6 x 1.5 in".
        let joins: [String?] = raws.indices.map { i in
            guard i + 1 < raws.count else { return nil }
            let r = raws[i], n = raws[i + 1]
            if !r.unit.isEmpty && r.unit != n.unit { return nil }
            let gap = sl(r.end, n.start)
            if RX.test("^\\s*(?:-|–|to)\\s*$", gap) { return "range" }
            if RX.test("^\\s*(?:x|by|\\*)\\s*$", gap) { return "dim" }
            return nil
        }
        func jn(_ i: Int) -> String? { i >= 0 && i < joins.count ? joins[i] : nil }
        if raws.count >= 2 { for i in stride(from: raws.count - 2, through: 0, by: -1) where jn(i) != nil && !raws[i + 1].unit.isEmpty && raws[i].unit.isEmpty {
            raws[i].unit = raws[i + 1].unit; raws[i].factor = raws[i + 1].factor; raws[i].kind = raws[i + 1].kind
        } }
        // "1 ft 2 in" is 14 in.
        var i0 = 0
        while i0 + 1 < raws.count {
            let r = raws[i0], n = raws[i0 + 1]
            if r.kind == "length" && n.kind == "in" && n.factor == 1 && RX.test("^\\s*$", sl(r.end, n.start)) { raws[i0 + 1].value = r.value * 12 + n.value; raws[i0 + 1].start = r.start; raws.remove(at: i0) }
            i0 += 1
        }
        // 3-D sizes: depth = last, diameter = the others (only for inch/mm sizes).
        var dimGroup: [Int: Int] = [:]
        for i in raws.indices {
            if jn(i) != "dim" || dimGroup[i] != nil { continue }
            var j = i; while jn(j) == "dim" { j += 1 }
            guard j < raws.count else { continue }
            for k in i...j { dimGroup[k] = i }
            if raws[j].kind == "length" { for k in i...j { raws[k].kind = "in"; raws[k].factor = 12 } }
            if raws[j].kind == "in" {
                if j - i >= 2 { raws[j].kind = "depth"; for k in i..<j { raws[k].kind = "diameter" } }
                else { for k in i...j { raws[k].kind = "diameter" } }
            }
        }

        let isNeg: (String) -> Bool = { w in self.negators.contains(w) || w.hasSuffix("n't") }
        let ruledWords = ["wider", "deeper", "larger", "bigger", "greater", "over", "more", "exceeding", "exceeds", "above", "than"]
        var tmp: [(Measurement, Bool)] = []
        var usedTo = -1
        for i in raws.indices {
            var r = raws[i]
            let wi = wordAt(r.start)
            var we = wordAt(r.end)
            while we < ws.count && ws[we].s < r.end { we += 1 }
            if r.unit.isEmpty && dimGroup[i] == nil {
                // Bare number: only a crack width shorthand ("w=.02", ".03 wide", "crack .02") counts, as inches, when small.
                if r.value > 0.1 || r.value <= 0 { continue }
                let near = [wd(we)?.w, wd(wi - 1)?.w, wd(wi - 2)?.w]
                let crackBefore = ws[max(0, wi - 8)..<min(wi, ws.count)].contains { $0.w.hasPrefix("crack") }
                if !near.contains(where: { x in guard let x = x else { return false }; return x == "wide" || x == "width" || x == "widest" || x == "w" || x.hasPrefix("crack") || (crackBefore && bareNear.contains(x)) }) { continue }
                r.unit = "in"; r.factor = 1; r.kind = "width"; r.assumed = true
            }
            var kind = r.kind
            var flag = r.assumed ? "assumed inches" : ""
            var other = false, member = false
            var a = we; if let x = wd(a), skip.contains(x.w), !x.brk { a += 1 }
            let after = wd(a).map { $0.brk ? "" : $0.w } ?? ""
            let afterKind = kindAfter[after]
            let floorWord = usedTo
            usedTo = afterKind != nil ? a : we - 1
            if kind == "length" && (afterKind == "diameter" || afterKind == "depth" || afterKind == "width") { kind = "in"; r.factor = 12 }
            if members.contains(after) { member = true }
            if afterKind != nil, let nx = wd(a + 1), !nx.brk, members.contains(nx.w), r.value * r.factor >= 1 { member = true }
            if ["in", "width", "depth", "diameter", "thickness"].contains(kind) {
                if afterKind == "other" { other = true }
                else if let ak = afterKind, kind == "in" { kind = ak }
                else if let ak = afterKind, dimGroup[i] == nil { kind = ak }
            }
            var cmp = 0, negated = false
            let pre = sl(r.start - 3, r.start)
            if RX.test(">\\s*=?\\s*$", pre) { cmp = 1 } else if RX.test("<\\s*=?\\s*$", pre) { cmp = -1 }
            if RX.test("^\\s*(?:\\+|plus\\b)", ns.substring(from: min(r.end, ns.length))) { cmp = 1 }
            var before: [String] = []
            var k = (wd(wi)?.brk ?? false) ? -1 : wi - 1
            while k > floorWord && before.count < 6 && k >= 0 {
                if RX.test("^\\d", ws[k].w) { break }
                before.append(ws[k].w); if ws[k].brk { break }
                k -= 1
            }
            let close = before.filter { !approx.contains($0) }
            let one = close.first ?? "", two = close.count > 1 ? close[1] + " " + close[0] : ""
            if cmp == 0 && (more.contains(one) || more.contains(two)) { cmp = 1 }
            if cmp == 0 && (less.contains(one) || less.contains(two)) { cmp = -1 }
            let ruledOut = cmp > 0 || before.contains { ruledWords.contains($0) }
            for (n, w) in before.enumerated() {
                if isNeg(w) && ((n == 0 && w != "no") || ruledOut) { negated = true }
                if let bk = kindBefore[w], n < 4, kind == "in", afterKind == nil { if bk == "other" { other = true } else { kind = bk } }
            }
            if members.contains(one) && (kind == "depth" || kind == "width") && r.value * r.factor >= 1 && dimGroup[i] == nil { member = true }
            if negated || member || other { continue }
            if kind == "in" { kind = "size" }
            var value = round4(r.value * r.factor)
            if cmp != 0 { value = round4(value + Double(cmp) * 0.0001); flag = (flag.isEmpty ? "" : flag + ", ") + (cmp > 0 ? "over" : "under") }
            tmp.append((Measurement(kind: kind, value: value, tok: TextNorm.rawTokens(sl(0, r.start)).count, flag: flag), isPast(ws, wi)))
        }
        func group(_ k: String) -> String { ["width", "depth", "diameter", "thickness", "size"].contains(k) ? "in" : k == "pct" ? "pct" : "" }
        var out: [Measurement] = []
        for (m, p) in tmp {
            if p && !group(m.kind).isEmpty {
                if tmp.contains(where: { !$0.1 && group($0.0.kind) == group(m.kind) }) { continue }
                out.append(Measurement(kind: m.kind, value: m.value, tok: m.tok, flag: m.flag.isEmpty ? "earlier reading" : m.flag + ", earlier reading"))
            } else { out.append(m) }
        }
        return out
    }

    /// Is the clause holding word wi an earlier reading ("was 0.03 last cycle")?
    func isPast(_ ws: [Word], _ wi: Int) -> Bool {
        guard wi < ws.count else { return false }
        var s = wi; while s > 0 && !ws[s].brk { s -= 1 }
        var e = wi + 1; while e < ws.count && !ws[e].brk { e += 1 }
        let text = " " + ws[s..<e].map { $0.w }.joined(separator: " ") + " "
        if now.contains(where: { text.contains(" " + $0 + " ") }) { return false }
        if pastNot.contains(where: { text.contains(" " + $0 + " ") }) { return false }
        return past.contains(where: { text.contains(" " + $0 + " ") }) || RX.test("\\b(?:19|20)\\d\\d\\b", text)
    }
}
