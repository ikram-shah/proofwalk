import Foundation

public enum Csv {
    public static let columns = ["call_id", "structure_id", "rated_at", "element", "defect", "cs", "quantity", "unit", "location", "label", "recheck", "source", "model", "edited", "note", "certified"]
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
