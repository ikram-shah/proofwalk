import Foundation

public struct CallParse { public let ok: Bool; public let call: ModelCall?; public let errors: [String]
    public var json: JSON { .object([("ok", .bool(ok)), ("call", call?.json ?? .null), ("errors", .array(errors.map { .string($0) }))]) } }

let fenceRe = try! NSRegularExpression(pattern: "```(?:json)?", options: [.caseInsensitive])

/// Strip code fences, take the outermost {...}, parse. Nil on failure.
public func jsonObject(_ raw: String) -> JSON? {
    let ns = raw as NSString
    let s = fenceRe.stringByReplacingMatches(in: raw, range: NSRange(location: 0, length: ns.length), withTemplate: "")
    guard let a = s.firstIndex(of: "{"), let b = s.lastIndex(of: "}"), a < b else { return nil }
    return try? JSON.parse(String(s[a...b]))
}
func isInt(_ j: JSON?) -> Int? { if let n = j?.num, n.isFinite, n == n.rounded(), abs(n) < 1e15 { return Int(n) }; return nil }
func present(_ j: JSON?) -> Bool { if let j = j, !j.isNull { return true }; return false }

/// Last-resort read of a cut-off or malformed answer: "d" and "cs" by pattern.
func salvage(_ raw: String) -> JSON? {
    let ns = raw as NSString
    guard let dm = RX.first("\"d\"\\s*:\\s*\"([^\"]{1,6})\"", raw) else { return nil }
    let d = ns.substring(with: dm.range(at: 1))
    let cs = RX.first("\"cs\"\\s*:\\s*([1-4])\\b", raw).map { Double(ns.substring(with: $0.range(at: 1)))! }
    return .object([("d", .string(d)), ("cs", cs.map { .number($0) } ?? .null), ("_salvaged", .bool(true))])
}

/// Pick one object from what the model wrote: an array of calls gives the one with the highest cs.
public func modelObject(_ raw: String) -> JSON? {
    let ns = raw as NSString
    let s = fenceRe.stringByReplacingMatches(in: raw, range: NSRange(location: 0, length: ns.length), withTemplate: "")
    if let a = s.firstIndex(of: "["), s.firstIndex(of: "{").map({ a < $0 }) ?? true, let b = s.lastIndex(of: "]"), a < b,
       let arr = (try? JSON.parse(String(s[a...b])))?.arr {
        let objs = arr.filter { $0.obj != nil }
        if var best = objs.first {
            for x in objs.dropFirst() where (isInt(x["cs"]) ?? 0) > (isInt(best["cs"]) ?? 0) { best = x }
            return best
        }
    }
    if let j = jsonObject(raw), j.obj != nil { return j }
    return salvage(raw)
}

func textField(_ v: JSON?, _ max: Int) -> String? {
    guard let s = v?.str?.trimmingCharacters(in: .whitespacesAndNewlines), !s.isEmpty, s.utf16.count <= max else { return nil }
    return s
}

/// Tolerant parse + strict validation of {"d","v","cs","q","loc","m","a"}. No retry on failure.
/// d "0" = no defect, "?" = could not read the note (cs then defaults to 1 and means nothing).
public func parseCall(_ raw: String) -> CallParse {
    guard let o = modelObject(raw) else { return CallParse(ok: false, call: nil, errors: ["no JSON object"]) }
    var errors: [String] = []
    if o["_salvaged"]?.bool == true { errors.append("salvaged") }
    var d: String?
    if let s = o["d"]?.str { d = s.trimmingCharacters(in: .whitespacesAndNewlines).uppercased() } else if let i = isInt(o["d"]) { d = String(i) }
    if d == nil || d!.range(of: "^(?:[A-Z0-9]{1,6}|\\?)$", options: .regularExpression) == nil { errors.append("d"); d = nil }
    var cs: Int?; if let c = isInt(o["cs"]), c >= 1, c <= 4 { cs = c }
    if cs == nil && (d == "0" || d == "?") { cs = 1 }
    if cs == nil { errors.append("cs") }
    var q: Double?
    // The on-device model often writes "q": "40".
    let qs = o["q"]?.str.flatMap { $0.range(of: "^\\s*[0-9]+(?:\\.[0-9]+)?\\s*$", options: .regularExpression) != nil ? Double($0.trimmingCharacters(in: .whitespaces)) : nil }
    if let n = qs ?? o["q"]?.num, n.isFinite, n >= 0 { q = n } else if present(o["q"]) { errors.append("q") }
    var m: [Int] = []
    if let a = o["m"]?.arr {
        for x in a {
            let n: Int? = x.str.flatMap { $0.range(of: "^[0-9]{1,2}$", options: .regularExpression) != nil ? Int($0) : nil } ?? isInt(x)
            if let i = n, i >= 1, i <= 99 { if !m.contains(i) { m.append(i) } } else { errors.append("m item") }
        }
    }
    else if present(o["m"]) { errors.append("m") }
    guard let dd = d, let cc = cs else { return CallParse(ok: false, call: nil, errors: errors) }
    let call = ModelCall(d: dd, cs: cc, q: q, m: m, v: textField(o["v"], 80), loc: textField(o["loc"], 80), cut: o["_salvaged"]?.bool == true)
    return CallParse(ok: errors.isEmpty, call: call, errors: errors)
}

/// The model's follow-up question ("a"), when it wrote one. Display text only.
public func askOf(_ raw: String) -> String? {
    guard let a = modelObject(raw)?["a"]?.str?.trimmingCharacters(in: .whitespacesAndNewlines), !a.isEmpty, a.utf16.count <= 160 else { return nil }
    return a
}
