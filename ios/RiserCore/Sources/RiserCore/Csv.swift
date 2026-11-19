import Foundation

public enum Csv {
    public static let columns = ["finding_id", "building", "component", "location", "class", "tag", "rule", "cite", "text", "original_note", "label", "guard_state", "owner_due", "ahj_due", "source", "model", "signed_off"]
    /// RFC 4180 field; formula-leading values are prefixed with ' to block CSV injection.
    public static func field(_ v: String?) -> String {
        var s = v ?? ""
        if let f = s.unicodeScalars.first, "=+-@\t\r".unicodeScalars.contains(f) { s = "'" + s }
        if s.unicodeScalars.contains(where: { $0 == "\"" || $0 == "," || $0 == "\r" || $0 == "\n" }) { s = "\"" + s.replacingOccurrences(of: "\"", with: "\"\"") + "\"" }
        return s
    }
    public static func toCsv(_ rows: [[String: String]]) -> String {
        ([columns.joined(separator: ",")] + rows.map { r in columns.map { field(r[$0]) }.joined(separator: ",") }).joined(separator: "\r\n") + "\r\n"
    }
}

/// Notices are filled from templates by code; no model writes notice text.
public final class Notices {
    let spec: Spec
    public init(_ spec: Spec) { self.spec = spec }
    public static func fill(_ tpl: String, _ slots: [String: String?], pattern: String = "\\{\\{([A-Za-z]+)\\}\\}", blank: (String) -> String = { "[\($0)]" }) -> String {
        let re = try! NSRegularExpression(pattern: pattern); let ns = tpl as NSString; var out = ""; var last = 0
        for m in re.matches(in: tpl, range: NSRange(location: 0, length: ns.length)) {
            out += ns.substring(with: NSRange(location: last, length: m.range.location - last))
            let k = ns.substring(with: m.range(at: 1))
            if let v = slots[k] ?? nil, !v.isEmpty { out += v } else { out += blank(k) }
            last = m.range.location + m.range.length
        }
        return out + ns.substring(from: last)
    }
    public func notice(_ kind: String, _ slots: [String: String?]) -> (subject: String, body: String) {
        let t = spec.notices["templates"]![kind]!
        return (Notices.fill(t["subject"]!.str!, slots), Notices.fill(t["body"]!.str!, slots))
    }
}
