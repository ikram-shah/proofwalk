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

/// Tolerant parse + strict validation of {"d","cs","q","m"}. No retry on failure.
public func parseCall(_ raw: String) -> CallParse {
    guard let o = jsonObject(raw), o.obj != nil else { return CallParse(ok: false, call: nil, errors: ["no JSON object"]) }
    var errors: [String] = []
    var d: String?
    if let s = o["d"]?.str { d = s.trimmingCharacters(in: .whitespacesAndNewlines).uppercased() } else if let i = isInt(o["d"]) { d = String(i) }
    if let x = d, x.range(of: "^[A-Z0-9]{1,6}$", options: .regularExpression) == nil { d = nil }
    if d == nil { errors.append("d") }
    var cs: Int?; if let c = isInt(o["cs"]), c >= 1, c <= 4 { cs = c }
    if cs == nil { errors.append("cs") }
    var q: Double?
    if let n = o["q"]?.num, n.isFinite, n >= 0 { q = n } else if present(o["q"]) { errors.append("q") }
    var m: [Int] = []
    if let a = o["m"]?.arr { for x in a { if let i = isInt(x), i >= 1, i <= 99 { if !m.contains(i) { m.append(i) } } else { errors.append("m item") } } }
    else if present(o["m"]) { errors.append("m") }
    guard let dd = d, let cc = cs else { return CallParse(ok: false, call: nil, errors: errors) }
    return CallParse(ok: errors.isEmpty, call: ModelCall(d: dd, cs: cc, q: q, m: m), errors: errors)
}
