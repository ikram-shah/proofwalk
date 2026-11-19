import Foundation

public struct Finding: Equatable { public var comp, loc, cls, rule, text: String; public var ask: String?
    public init(comp: String, loc: String, cls: String, rule: String, text: String, ask: String?) { self.comp = comp; self.loc = loc; self.cls = cls; self.rule = rule; self.text = text; self.ask = ask }
    public var json: JSON { .object([("comp", .string(comp)), ("loc", .string(loc)), ("cls", .string(cls)), ("rule", .string(rule)), ("text", .string(text)), ("ask", ask.map { .string($0) } ?? .null)]) } }
public struct ParseResult { public let ok: Bool; public let findings: [Finding]; public let errors: [String]; public let raw: String }

/// Tolerant JSON parse + strict validation of the compact schema. No retry on failure.
public final class Parser {
    let comps, classes: [String]; let maxF: Int
    public init(_ spec: Spec) { comps = spec.enumValues("comp"); classes = spec.enumValues("cls"); maxF = spec.maxFindings }
    public func parse(_ raw: String) -> ParseResult {
        var s = raw
        if let re = try? NSRegularExpression(pattern: "```(?:json)?", options: [.caseInsensitive]) { s = re.stringByReplacingMatches(in: s, range: NSRange(location: 0, length: (s as NSString).length), withTemplate: "") }
        guard let a = s.firstIndex(of: "{"), let b = s.lastIndex(of: "}"), a <= b else { return ParseResult(ok: false, findings: [], errors: ["no JSON object"], raw: raw) }
        guard let v = try? JSON.parse(String(s[a...b])) else { return ParseResult(ok: false, findings: [], errors: ["invalid JSON"], raw: raw) }
        guard case .object = v, let arr = v["f"]?.arr else { return ParseResult(ok: false, findings: [], errors: ["missing f array"], raw: raw) }
        var errors: [String] = []; var out: [Finding] = []
        for (i, x) in arr.enumerated() {
            let o: JSON
            switch x { case .object: o = x; case .array: o = .object([]); default: errors.append("f[\(i)]: not an object"); continue }
            func present(_ k: String) -> Bool { if let v = o[k] { return !v.isNull }; return false }
            var e: [String] = []
            if !comps.contains(o["comp"]?.str ?? "\u{0}") { e.append("comp") }
            if !classes.contains(o["cls"]?.str ?? "\u{0}") { e.append("cls") }
            if o["rule"]?.str == nil { e.append("rule") }
            if (o["text"]?.str ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { e.append("text") }
            if present("loc") && o["loc"]?.str == nil { e.append("loc") }
            if present("ask") && o["ask"]?.str == nil { e.append("ask") }
            if !e.isEmpty { errors.append("f[\(i)]: bad \(e.joined(separator: ","))"); continue }
            let ask = o["ask"]?.str?.trimmingCharacters(in: .whitespacesAndNewlines)
            out.append(Finding(comp: o["comp"]!.str!, loc: (o["loc"]?.str ?? "").trimmingCharacters(in: .whitespacesAndNewlines), cls: o["cls"]!.str!,
                               rule: o["rule"]!.str!.trimmingCharacters(in: .whitespacesAndNewlines), text: o["text"]!.str!.trimmingCharacters(in: .whitespacesAndNewlines), ask: (ask?.isEmpty ?? true) ? nil : ask))
        }
        if out.count > maxF { errors.append("more than \(maxF) findings; extra dropped"); out = Array(out.prefix(maxF)) }
        return ParseResult(ok: errors.isEmpty, findings: out, errors: errors, raw: raw)
    }
}
