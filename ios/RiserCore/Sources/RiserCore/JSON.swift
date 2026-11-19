import Foundation

/// Minimal JSON value with ordered objects, so prompt text matches TypeScript JSON.stringify byte for byte.
public indirect enum JSON: Equatable, CustomStringConvertible {
    case null, bool(Bool), number(Double), string(String), array([JSON]), object([(String, JSON)])

    public static func == (a: JSON, b: JSON) -> Bool {
        switch (a, b) {
        case (.null, .null): return true
        case let (.bool(x), .bool(y)): return x == y
        case let (.number(x), .number(y)): return x == y
        case let (.string(x), .string(y)): return x == y
        case let (.array(x), .array(y)): return x == y
        case let (.object(x), .object(y)):
            guard x.count == y.count else { return false }
            let dy = Dictionary(y, uniquingKeysWith: { $1 })
            return x.allSatisfy { k, v in dy[k].map { $0 == v } ?? false }
        default: return false
        }
    }
    public subscript(key: String) -> JSON? { if case let .object(o) = self { return o.last(where: { $0.0 == key })?.1 }; return nil }
    public subscript(i: Int) -> JSON? { if case let .array(a) = self, i < a.count { return a[i] }; return nil }
    public var str: String? { if case let .string(s) = self { return s }; return nil }
    public var num: Double? { if case let .number(n) = self { return n }; return nil }
    public var int: Int? { num.map { Int($0) } }
    public var bool: Bool? { if case let .bool(b) = self { return b }; return nil }
    public var arr: [JSON]? { if case let .array(a) = self { return a }; return nil }
    public var obj: [(String, JSON)]? { if case let .object(o) = self { return o }; return nil }
    public var isNull: Bool { if case .null = self { return true }; return false }
    public var strings: [String] { arr?.compactMap { $0.str } ?? [] }

    /// Compact serialization compatible with JSON.stringify.
    public var description: String {
        switch self {
        case .null: return "null"
        case let .bool(b): return b ? "true" : "false"
        case let .number(n): return n == n.rounded() && abs(n) < 1e15 ? String(Int64(n)) : String(n)
        case let .string(s): return JSON.quote(s)
        case let .array(a): return "[" + a.map { $0.description }.joined(separator: ",") + "]"
        case let .object(o): return "{" + o.map { JSON.quote($0.0) + ":" + $0.1.description }.joined(separator: ",") + "}"
        }
    }
    static func quote(_ s: String) -> String {
        var out = "\""
        for u in s.unicodeScalars {
            switch u {
            case "\"": out += "\\\""
            case "\\": out += "\\\\"
            case "\n": out += "\\n"
            case "\r": out += "\\r"
            case "\t": out += "\\t"
            case "\u{08}": out += "\\b"
            case "\u{0C}": out += "\\f"
            default:
                if u.value < 0x20 { out += String(format: "\\u%04x", u.value) } else { out.unicodeScalars.append(u) }
            }
        }
        return out + "\""
    }

    public struct ParseError: Error {}
    public static func parse(_ text: String) throws -> JSON {
        var p = Parser(Array(text.unicodeScalars))
        p.ws(); let v = try p.value(); p.ws()
        guard p.i == p.s.count else { throw ParseError() }
        return v
    }

    struct Parser {
        let s: [Unicode.Scalar]; var i = 0
        init(_ s: [Unicode.Scalar]) { self.s = s }
        mutating func ws() { while i < s.count, [" ", "\n", "\r", "\t"].contains(s[i]) { i += 1 } }
        mutating func lit(_ w: String) throws { for c in w.unicodeScalars { guard i < s.count, s[i] == c else { throw ParseError() }; i += 1 } }
        mutating func value() throws -> JSON {
            guard i < s.count else { throw ParseError() }
            switch s[i] {
            case "{":
                i += 1; ws(); var o: [(String, JSON)] = []
                if i < s.count, s[i] == "}" { i += 1; return .object(o) }
                while true {
                    ws(); guard i < s.count, s[i] == "\"" else { throw ParseError() }
                    let k = try string(); ws(); try lit(":"); ws(); o.append((k, try value())); ws()
                    guard i < s.count else { throw ParseError() }
                    if s[i] == "," { i += 1; continue }
                    if s[i] == "}" { i += 1; return .object(o) }
                    throw ParseError()
                }
            case "[":
                i += 1; ws(); var a: [JSON] = []
                if i < s.count, s[i] == "]" { i += 1; return .array(a) }
                while true {
                    ws(); a.append(try value()); ws()
                    guard i < s.count else { throw ParseError() }
                    if s[i] == "," { i += 1; continue }
                    if s[i] == "]" { i += 1; return .array(a) }
                    throw ParseError()
                }
            case "\"": return .string(try string())
            case "t": try lit("true"); return .bool(true)
            case "f": try lit("false"); return .bool(false)
            case "n": try lit("null"); return .null
            default:
                let start = i
                while i < s.count, "+-0123456789.eE".unicodeScalars.contains(s[i]) { i += 1 }
                guard let d = Double(String(String.UnicodeScalarView(s[start..<i]))), i > start else { throw ParseError() }
                return .number(d)
            }
        }
        mutating func string() throws -> String {
            i += 1; var out = String.UnicodeScalarView()
            while i < s.count {
                let c = s[i]; i += 1
                if c == "\"" { return String(out) }
                if c.value < 0x20 { throw ParseError() }
                if c != "\\" { out.append(c); continue }
                guard i < s.count else { throw ParseError() }
                let e = s[i]; i += 1
                switch e {
                case "\"": out.append("\""); case "\\": out.append("\\"); case "/": out.append("/")
                case "n": out.append("\n"); case "r": out.append("\r"); case "t": out.append("\t")
                case "b": out.append("\u{08}"); case "f": out.append("\u{0C}")
                case "u":
                    func hex() throws -> UInt32 { guard i + 4 <= s.count, let v = UInt32(String(String.UnicodeScalarView(s[i..<i + 4])), radix: 16) else { throw ParseError() }; i += 4; return v }
                    var v = try hex()
                    if (0xD800...0xDBFF).contains(v), i + 6 <= s.count, s[i] == "\\", s[i + 1] == "u" { i += 2; let lo = try hex(); v = 0x10000 + ((v - 0xD800) << 10) + (lo - 0xDC00) }
                    guard let sc = Unicode.Scalar(v) else { throw ParseError() }
                    out.append(sc)
                default: throw ParseError()
                }
            }
            throw ParseError()
        }
    }
}
