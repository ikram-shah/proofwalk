import Foundation

public enum InferenceMode: String { case preferOnDevice = "PREFER_ON_DEVICE", onlyOnDevice = "ONLY_ON_DEVICE", onlyInCloud = "ONLY_IN_CLOUD", preferInCloud = "PREFER_IN_CLOUD" }
public enum ReviewKind: String { case secondOpinion = "SECOND_OPINION", closeCheck = "CLOSE_CHECK" }
public struct InferenceResult { public let json, source, modelId: String; public let latencyMs: Int; public let bytesSent: Int; public let providerName: String
    public init(json: String, source: String, modelId: String, latencyMs: Int, bytesSent: Int, providerName: String) { self.json = json; self.source = source; self.modelId = modelId; self.latencyMs = latencyMs; self.bytesSent = bytesSent; self.providerName = providerName } }

/// Same interface on every platform (section 5.3).
public protocol InferenceProvider: AnyObject {
    var name: String { get }
    func structure(prompt: String, note: String, mode: InferenceMode) async throws -> InferenceResult
    func review(_ masked: MaskedText, kind: ReviewKind) async throws -> InferenceResult
}

public struct FixtureRecord { public let key, promptVersion, model, source, json: String; public let latencyMs: Int }
public struct FixtureMiss: Error {}

/// Replays recorded responses keyed by sha256(promptVersion + model + input).
public final class FixtureProvider: InferenceProvider {
    public let name = "FIXTURE"
    let byKey: [String: FixtureRecord]; let pv, routine, reviewModel: String
    public init(_ records: [FixtureRecord], promptVersion: String, routineModel: String, reviewModel: String) { byKey = Dictionary(records.map { ($0.key, $0) }, uniquingKeysWith: { a, _ in a }); pv = promptVersion; routine = routineModel; self.reviewModel = reviewModel }
    public static func parse(_ json: String) -> [FixtureRecord] {
        ((try? JSON.parse(json))?.arr ?? []).compactMap { o in guard let k = o["key"]?.str else { return nil }; return FixtureRecord(key: k, promptVersion: o["promptVersion"]?.str ?? "", model: o["model"]?.str ?? "", source: o["source"]?.str ?? "", json: o["json"]?.str ?? "", latencyMs: o["latencyMs"]?.int ?? 0) }
    }
    public func has(_ input: String, review: Bool = false) -> Bool { byKey[fixtureKey(pv, review ? reviewModel : routine, input)] != nil }
    func get(_ model: String, _ input: String) throws -> InferenceResult {
        guard let r = byKey[fixtureKey(pv, model, input)] else { throw FixtureMiss() }
        return InferenceResult(json: r.json, source: "FIXTURE", modelId: "\(r.model) (recorded \(r.source))", latencyMs: r.latencyMs, bytesSent: 0, providerName: "FIXTURE")
    }
    public func structure(prompt: String, note: String, mode: InferenceMode) async throws -> InferenceResult { try get(routine, prompt) }
    public func review(_ masked: MaskedText, kind: ReviewKind) async throws -> InferenceResult { try get(reviewModel, masked.value) }
}

/// Deterministic, rule-based, schema-valid output. Labelled MOCK in the HUD; never passes for a model.
public final class MockProvider: InferenceProvider {
    public let name = "MOCK"
    let spec: Spec; let text: TextNorm; let guardr: Guard; let rules: [([NSRegularExpression], String)]; let locRe: NSRegularExpression; let ask: String; let catToRule: [String: String]
    public init(_ spec: Spec) {
        self.spec = spec; text = TextNorm(spec); guardr = Guard(spec, text: text)
        rules = (spec.mock["rules"]?.arr ?? []).map { r in (r["all"]!.strings.map { try! NSRegularExpression(pattern: $0) }, r["rule"]!.str!) }
        locRe = try! NSRegularExpression(pattern: spec.mock["locationRegex"]!.str!); ask = spec.mock["impairmentAsk"]!.str!
        catToRule = Dictionary((spec.components["guardCategoryToRule"]?.obj ?? []).map { ($0.0, $0.1.str!) }, uniquingKeysWith: { a, _ in a })
    }
    static func has(_ re: NSRegularExpression, _ s: String) -> Bool { re.firstMatch(in: s, range: NSRange(location: 0, length: (s as NSString).length)) != nil }
    public func structureNote(_ note: String) -> JSON {
        var f: [JSON] = []
        let raw = TextNorm.splitSentences(note, ".;!?\n"); let lower = note.lowercased()
        let techRestored = lower.contains("tech answer: restored") || lower.contains("tech answer: closed for test")
        for (i, s) in TextNorm.splitSentences(text.preNormalize(note), spec.guardSpec["sentenceSplit"]!.str!).enumerated() {
            if f.count >= spec.maxFindings { break }
            let norm = text.tokens(s).joined(separator: " "); if norm.isEmpty { continue }
            let g = guardr.sentence(s, i)
            if let g = g, g.state == "AMBIGUOUS", techRestored { continue }
            var ruleId: String?
            if let g = g, g.state == "ACTIVE" || g.state == "AMBIGUOUS" { ruleId = catToRule[guardr.categoryOf(g.subject)] }
            else if let g = g, g.state == "RESTORED_OR_TEST" { continue }
            else { ruleId = rules.first { $0.0.allSatisfy { MockProvider.has($0, norm) } }?.1 }
            guard let id = ruleId, let r = spec.rule(id) else { continue }
            let ls = s.lowercased() as NSString
            let loc = locRe.firstMatch(in: ls as String, range: NSRange(location: 0, length: ls.length)).map { ls.substring(with: $0.range(at: 1)) } ?? ""
            let words = (i < raw.count ? raw[i] : s).split(whereSeparator: { $0.isWhitespace }).prefix(20).joined(separator: " ")
            f.append(.object([("comp", .string(r.component)), ("loc", .string(loc.split(separator: " ").prefix(6).joined(separator: " "))), ("cls", .string(r.cls)), ("rule", .string(r.id)),
                              ("text", .string(words.prefix(1).uppercased() + words.dropFirst())), ("ask", r.cls == "impairment" ? .string(ask) : .null)]))
        }
        return .object([("f", .array(f))])
    }
    public func structure(prompt: String, note: String, mode: InferenceMode) async throws -> InferenceResult {
        InferenceResult(json: structureNote(note).description, source: "MOCK", modelId: "mock-rules-v1", latencyMs: 0, bytesSent: 0, providerName: "MOCK")
    }
    public func review(_ masked: MaskedText, kind: ReviewKind) async throws -> InferenceResult {
        func extract(_ marker: String) -> JSON? {
            guard let r = masked.value.range(of: marker) else { return nil }
            let rest = Array(masked.value[r.upperBound...].unicodeScalars)
            guard let a = rest.firstIndex(where: { $0 == "[" || $0 == "{" }) else { return nil }
            let open = rest[a], close: Unicode.Scalar = open == "[" ? "]" : "}"; var depth = 0
            for j in a..<rest.count { if rest[j] == open { depth += 1 } else if rest[j] == close { depth -= 1; if depth == 0 { return try? JSON.parse(String(String.UnicodeScalarView(rest[a...j]))) } } }
            return nil
        }
        let out: JSON
        if kind == .secondOpinion {
            let fd = extract("DRAFT FINDING:")
            out = .object([("kind", .string("SECOND_OPINION")), ("summary", .string("Mock review: no model was called.")), ("greenTagAllowed", .null), ("items", .array([.object([
                ("findingId", .string(fd?["id"]?.str ?? "unknown")), ("action", .string("CONFIRM")), ("proposedClass", .null), ("proposedRule", .null), ("repeatOf", .null), ("duplicateOf", .null),
                ("cite", fd?["rule"] ?? .null), ("reason", .string("MOCK: rule-based check only."))])]))])
        } else {
            let report = extract("REPORT (masked):")?.arr ?? [], history = extract("HISTORY (prior inspections):")?.arr ?? []
            let open = history.filter { $0["status"]?.str != "corrected" }
            let items: [JSON] = report.compactMap { r in
                guard let h = open.first(where: { $0["rule"] == r["rule"] }) else { return nil }
                return .object([("findingId", r["id"] ?? .null), ("action", .string("FLAG_REPEAT")), ("proposedClass", .null), ("proposedRule", .null), ("repeatOf", h["id"] ?? .null), ("duplicateOf", .null),
                                ("cite", .string("69A-46.041(4)(a)")), ("reason", .string("MOCK: same rule \(r["rule"]?.str ?? "") open from prior inspection \(h["date"]?.str ?? "")".trimmingCharacters(in: .whitespaces)))])
            }
            out = .object([("kind", .string("CLOSE_CHECK")), ("summary", .string("Mock close check: repeats matched by rule ID only.")), ("greenTagAllowed", .bool(open.isEmpty)), ("items", .array(items))])
        }
        return InferenceResult(json: out.description, source: "MOCK", modelId: "mock-rules-v1", latencyMs: 0, bytesSent: 0, providerName: "MOCK")
    }
}
