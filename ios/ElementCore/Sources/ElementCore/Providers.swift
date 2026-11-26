import Foundation

public enum InferenceMode: String { case preferOnDevice = "PREFER_ON_DEVICE", onlyOnDevice = "ONLY_ON_DEVICE", onlyInCloud = "ONLY_IN_CLOUD", preferInCloud = "PREFER_IN_CLOUD" }
public enum CloudKind: String { case recheck = "RECHECK", record = "RECORD", compile = "COMPILE" }
public struct ImagePart { public let mimeType: String; public let data: Data; public init(mimeType: String, data: Data) { self.mimeType = mimeType; self.data = data } }
public struct InferenceResult { public let json, source, modelId: String; public let latencyMs: Int; public let bytesSent: Int; public let providerName: String
    public init(json: String, source: String, modelId: String, latencyMs: Int, bytesSent: Int, providerName: String) { self.json = json; self.source = source; self.modelId = modelId; self.latencyMs = latencyMs; self.bytesSent = bytesSent; self.providerName = providerName } }

/// Same interface on every platform.
public protocol InferenceProvider: AnyObject {
    var name: String { get }
    /// The on-device element call (hybrid: PREFER_ON_DEVICE).
    func call(prompt: String, note: String, mode: InferenceMode) async throws -> InferenceResult
    /// Cloud-only work; MaskedText only, so unmasked notes cannot reach it by construction.
    func cloud(_ payload: MaskedText, kind: CloudKind, image: ImagePart?) async throws -> InferenceResult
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
    public func has(_ input: String, cloud: Bool = false) -> Bool { byKey[fixtureKey(pv, cloud ? reviewModel : routine, input)] != nil }
    func get(_ model: String, _ input: String) throws -> InferenceResult {
        guard let r = byKey[fixtureKey(pv, model, input)] else { throw FixtureMiss() }
        return InferenceResult(json: r.json, source: "FIXTURE", modelId: "\(r.model) (recorded \(r.source))", latencyMs: r.latencyMs, bytesSent: 0, providerName: "FIXTURE")
    }
    public func call(prompt: String, note: String, mode: InferenceMode) async throws -> InferenceResult { try get(routine, prompt) }
    public func cloud(_ payload: MaskedText, kind: CloudKind, image: ImagePart?) async throws -> InferenceResult { try get(reviewModel, payload.value) }
}

/// Code-only answers in the model's format. Labelled MOCK; never passes for a model.
public final class MockProvider: InferenceProvider {
    public let name = "MOCK"
    let caller: Caller; let modelId: String
    public init(_ caller: Caller) { self.caller = caller; modelId = caller.spec.mock["modelId"]!.str! }

    static func first(_ pattern: String, _ text: String) -> NSTextCheckingResult? {
        try! NSRegularExpression(pattern: pattern, options: [.anchorsMatchLines]).firstMatch(in: text, range: NSRange(location: 0, length: (text as NSString).length))
    }
    /// Rebuild the card the prompt carries (pack, element, unit, total, defects, fracture flag).
    public func cardFromPrompt(_ prompt: String) -> Card? {
        let ns = prompt as NSString
        guard let pk = MockProvider.first("^PACK (\\S+)", prompt), let el = MockProvider.first("^ELEMENT (\\S+) (.*?) \\| unit (\\S+) \\| total ([0-9.]+) \\| fracture critical: (yes|no)$", prompt) else { return nil }
        let ids = try! NSRegularExpression(pattern: "^DEFECT (\\S+) ", options: [.anchorsMatchLines]).matches(in: prompt, range: NSRange(location: 0, length: ns.length)).map { ns.substring(with: $0.range(at: 1)) }
        guard var card = try? caller.cards.compile(ns.substring(with: pk.range(at: 1)), CardInput(structureId: "", bridgeName: "", elementId: ns.substring(with: el.range(at: 1)), totalQty: Double(ns.substring(with: el.range(at: 4))) ?? 0,
                                                                                              fractureCritical: ns.substring(with: el.range(at: 5)) == "yes", last: nil, overrides: [])) else { return nil }
        card.defects = card.defects.filter { ids.contains($0.id) }
        return card
    }
    public func mockCall(_ prompt: String, _ note: String) -> JSON {
        guard let card = cardFromPrompt(prompt) else { return ModelCall(d: "0", cs: 1, q: nil, m: []).json }
        let r = caller.call(card, note, nil)
        return ModelCall(d: r.defect ?? "0", cs: r.cs ?? 1, q: r.q, m: r.checklist.filter { !$0.present }.map { $0.id }).json
    }
    static func section(_ text: String, _ start: String, _ end: String) -> String {
        guard let a = text.range(of: start) else { return "" }
        let rest = text[a.upperBound...]
        let body = rest.range(of: end).map { rest[..<$0.lowerBound] } ?? rest
        return String(body).trimmingCharacters(in: .whitespacesAndNewlines)
    }
    /// Re-runs the code call on the note and disagrees only when words or numbers support a higher state than the field call.
    public func mockRecheck(_ payload: String) -> JSON {
        let call = (try? JSON.parse(MockProvider.section(payload, "FIELD CALL:\n", "\nNOTE (masked):"))) ?? .object([])
        let note = MockProvider.section(payload, "NOTE (masked):\n", "\nFULL MANUAL TEXT:")
        func out(_ v: String, _ d: String?, _ cs: Int?, _ reason: String, _ used: [String]) -> JSON {
            .object([("v", .string(v)), ("d", d.map { .string($0) } ?? .null), ("cs", cs.map { .number(Double($0)) } ?? .null), ("q", .null), ("reason", .string(reason)), ("used", .array(used.map { .string($0) }))])
        }
        guard let pk = call["pack"]?.str, let el = call["element"]?.str,
              let card = try? caller.cards.compile(pk, CardInput(structureId: "", bridgeName: "", elementId: el, totalQty: 0, fractureCritical: false, last: nil, overrides: [])) else {
            return out("UNSURE", nil, nil, "MOCK: field call not readable.", ["note"])
        }
        let r = caller.call(card, note, nil)
        let floor = max(r.measured?.cs ?? 0, r.cue?.cs ?? 0)
        if floor > 0, let fc = isInt(call["cs"]), floor > fc {
            return out("DISAGREE", r.defect, floor, "MOCK: the note supports \([r.measured?.why, r.cue?.why].compactMap { $0 }.joined(separator: "; ")), above the field call.", ["note", "manual"])
        }
        return out("AGREE", nil, nil, "MOCK: rule-based re-read of the note found nothing higher.", ["note", "manual"])
    }
    public func mockCloud(_ payload: String, _ kind: CloudKind) -> JSON {
        switch kind {
        case .recheck: return mockRecheck(payload)
        case .record: return .object([("issues", .array([])), ("narrative", .string("MOCK: no model was called. Code record checks ran on the phone."))])
        case .compile:
            guard let a = payload.firstIndex(of: "{"), let b = payload.range(of: "\nFULL MANUAL TEXT") else { return .object([]) }
            return (try? JSON.parse(String(payload[a..<b.lowerBound]).trimmingCharacters(in: .whitespacesAndNewlines))) ?? .object([])
        }
    }
    public func call(prompt: String, note: String, mode: InferenceMode) async throws -> InferenceResult {
        InferenceResult(json: mockCall(prompt, note).description, source: "MOCK", modelId: modelId, latencyMs: 0, bytesSent: 0, providerName: "MOCK")
    }
    public func cloud(_ payload: MaskedText, kind: CloudKind, image: ImagePart?) async throws -> InferenceResult {
        InferenceResult(json: mockCloud(payload.value, kind).description, source: "MOCK", modelId: modelId, latencyMs: 0, bytesSent: 0, providerName: "MOCK")
    }
}

public struct RunResult { public let status: String; public let prompt: BuiltCallPrompt; public let inference: InferenceResult?; public let rawText: String; public let schemaValid: Bool; public let parseErrors: [String]; public let result: CallResult; public let error: String? }

/// Live checklist (every keystroke) and the on-device call (on a pause or sentence end).
public final class Engine {
    public let spec: Spec; public let caller: Caller; public let prompts: Prompts; public let cloud: Cloud; public let records: Records; public let mask: Mask
    public init(_ spec: Spec) { self.spec = spec; caller = Caller(spec); prompts = Prompts(caller); cloud = Cloud(spec); records = Records(spec); mask = Mask(spec) }
    /// The on-device safety filter's refusal ("Response may contain sensitive or unsafe content").
    public static func isOnDeviceRefusal(_ msg: String) -> Bool { msg.range(of: "unsafe content|guardrail", options: [.regularExpression, .caseInsensitive]) != nil }
    public func live(_ card: Card, _ note: String, attachments: [String] = []) -> CallResult { caller.call(card, note, nil, attachments: attachments) }
    public func run(card: Card, note: String, provider: InferenceProvider, attachments: [String] = [], mode: InferenceMode = .preferOnDevice) async -> RunResult {
        let prompt = prompts.build(card, note)
        func fallback(_ status: String, _ err: String) -> RunResult { RunResult(status: status, prompt: prompt, inference: nil, rawText: "", schemaValid: false, parseErrors: [], result: caller.call(card, note, nil, attachments: attachments), error: err) }
        if prompt.budget.status == "NOTE_TOO_LONG" { return fallback("NOTE_TOO_LONG", "note too long for one element call") }
        if prompt.budget.status != "OK" { return fallback("ERROR", prompt.budget.status) }
        let inf: InferenceResult
        do { inf = try await provider.call(prompt: prompt.text, note: note, mode: mode) }
        catch {
            // The on-device safety filter sometimes refuses an ordinary note (17 of 660 in eval v2). In hybrid mode that note
            // goes to the cloud model instead of a code-only rating; with no signal the cloud call fails and code rates it. Same as engine.ts.
            let msg = "\(error)"
            guard mode == .preferOnDevice, Engine.isOnDeviceRefusal(msg) else { return fallback("ERROR", msg) }
            do { inf = try await provider.call(prompt: prompt.text, note: note, mode: .onlyInCloud) } catch { return fallback("ERROR", msg) }
        }
        let parsed = parseCall(inf.json)
        return RunResult(status: "OK", prompt: prompt, inference: inf, rawText: inf.json, schemaValid: parsed.ok, parseErrors: parsed.errors, result: caller.call(card, note, parsed.call, attachments: attachments), error: nil)
    }
}
