import Foundation

/// Text that has passed through Mask.run(). Cloud request builders accept only this type (D12).
public struct MaskedText: Equatable { public let value: String; fileprivate init(_ v: String) { value = v }
    /// Only for app-generated text that holds no secrets.
    public static func trusted(_ s: String) -> MaskedText { MaskedText(s) } }
public struct MaskResult { public let text: MaskedText; public let counts: [String: Int] }

public final class Mask {
    struct Pat { let kind: String; let re: NSRegularExpression; let group: Int }
    let pats: [Pat]
    public init(_ spec: Spec) {
        pats = (spec.mask["patterns"]?.arr ?? []).map { p in
            let opts: NSRegularExpression.Options = (p["flags"]?.str ?? "").contains("i") ? [.caseInsensitive] : []
            return Pat(kind: p["kind"]!.str!, re: try! NSRegularExpression(pattern: p["regex"]!.str!, options: opts), group: p["group"]!.int!)
        }
    }
    public func run(_ input: String) -> MaskResult {
        var text = input as NSString; var counts: [String: Int] = [:]
        for p in pats {
            var values: [String: String] = [:]; let out = NSMutableString(capacity: text.length); var last = 0
            for m in p.re.matches(in: text as String, range: NSRange(location: 0, length: text.length)) {
                let r = p.group > 0 ? m.range(at: p.group) : m.range
                if r.location == NSNotFound { continue }
                let secret = text.substring(with: r)
                let token: String
                if let t = values[secret] { token = t } else { let n = (counts[p.kind] ?? 0) + 1; counts[p.kind] = n; token = "[\(p.kind)-\(n)]"; values[secret] = token }
                out.append(text.substring(with: NSRange(location: last, length: r.location - last))); out.append(token)
                last = r.location + r.length
            }
            out.append(text.substring(from: last)); text = out
        }
        return MaskResult(text: .trusted(text as String), counts: counts)
    }
}
