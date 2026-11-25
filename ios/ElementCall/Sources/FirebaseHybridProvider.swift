import ElementCore
import FirebaseAILogic
import Foundation

/// Real Firebase AI Logic hybrid calls on iOS.
/// Element call: HybridModel(primary: Apple's on-device model, secondary: cloud Gemini), a fresh session per call (a session keeps history).
/// Cloud work (re-check with the photo, record check, card compile): cloud Gemini only, MaskedText only.
/// API shapes to confirm against the installed firebase-ios-sdk on a Mac: HUMAN_TODO E-H8.
final class FirebaseHybridProvider: InferenceProvider {
    let name = "FIREBASE"
    private let ai = FirebaseAI.firebaseAI(backend: .googleAI())
    var routineModel: String
    var reviewModel: String
    var maxOutputTokens: Int
    /// Cloud answer cap (spec.json cloudMaxOutputTokens): cloud Gemini gets cut off at the 32-token on-device cap.
    static let cloudMaxOutputTokens = 128
    /// On-device answer floor: a fenced, pretty-printed answer needs about 60 tokens; 128 leaves room.
    static let deviceMinOutputTokens = 128

    init(routineModel: String, reviewModel: String, maxOutputTokens: Int) {
        self.routineModel = routineModel; self.reviewModel = reviewModel; self.maxOutputTokens = maxOutputTokens
    }

    /// Availability banner text; nil when the on-device model is ready.
    var availabilityNote: String? {
        switch FirebaseAI.SystemLanguageModel.default.availability {
        case .available: return nil
        case .unavailable(.appleIntelligenceNotEnabled): return "Apple Intelligence is off. Calls fall back to the cloud when there is signal."
        case .unavailable(.deviceNotEligible): return "This device has no on-device model. Calls fall back to the cloud when there is signal."
        case .unavailable(.modelNotReady): return "On-device model is still downloading. Calls fall back to the cloud when there is signal."
        case .unavailable: return "On-device model unavailable. Calls fall back to the cloud when there is signal."
        }
    }

    func call(prompt: String, note: String, mode: InferenceMode) async throws -> InferenceResult {
        let cloud = ai.geminiModel(name: routineModel)
        // Output cap: about 20 tokens of codes are needed; decode is the slow part on device.
        // The on-device model pretty-prints inside a ```json fence, so a full answer is about 40-60 tokens.
        // A deployed Remote Config can still hold the old 32, which cut every answer off mid-object, so floor it here.
        // A fresh session per attempt, so a failed attempt leaves no history behind.
        let (response, t0) = try await withRetry {
            let session: GenerativeModelSession
            switch mode {
            case .onlyInCloud: session = self.ai.generativeModelSession(model: cloud)
            case .onlyOnDevice: session = self.ai.generativeModelSession(model: FirebaseAI.SystemLanguageModel.default)
            default: session = self.ai.generativeModelSession(model: HybridModel(primary: FirebaseAI.SystemLanguageModel.default, secondary: cloud))
            }
            let start = Date()
            let r = try await session.respond(to: prompt, options: .hybrid(
                gemini: GenerationConfig(temperature: 0.1, maxOutputTokens: Self.cloudMaxOutputTokens, responseMIMEType: "application/json"),
                foundationModels: FirebaseAI.GenerationOptions(temperature: 0.1, maximumResponseTokens: max(self.maxOutputTokens, Self.deviceMinOutputTokens))))
            return (r, start)
        }
        let modelVersion = response.rawResponse.modelVersion
        // Provenance comes from the SDK response: the on-device model reports apple-foundation-models-...
        let onDevice = modelVersion.hasPrefix("apple-foundation-models")
        return InferenceResult(json: response.content, source: onDevice ? "ON_DEVICE" : "IN_CLOUD", modelId: modelVersion,
                               latencyMs: Int(Date().timeIntervalSince(t0) * 1000), bytesSent: onDevice ? 0 : prompt.utf8.count, providerName: "FIREBASE")
    }

    func cloud(_ payload: MaskedText, kind: CloudKind, image: ImagePart?) async throws -> InferenceResult {
        // The visit report (RECORD) and card compile run on the routine model (Flash-Lite); only a re-check uses the review model.
        let name = kind == .recheck ? reviewModel : routineModel
        let model = ai.generativeModel(modelName: name, generationConfig: GenerationConfig(temperature: 0.1, maxOutputTokens: 4096, responseMIMEType: "application/json"))
        let (response, t0) = try await withRetry { () async throws -> (GenerateContentResponse, Date) in
            let start = Date()
            if let img = image, kind == .recheck {
                return (try await model.generateContent(payload.value, InlineDataPart(data: img.data, mimeType: img.mimeType)), start)
            }
            return (try await model.generateContent(payload.value), start)
        }
        return InferenceResult(json: response.text ?? "", source: "IN_CLOUD", modelId: name, latencyMs: Int(Date().timeIntervalSince(t0) * 1000),
                               bytesSent: payload.value.utf8.count + (image?.data.count ?? 0), providerName: "FIREBASE")
    }

    /// Busy (500/503) and rate-limit (429) answers usually clear in seconds: retry twice, then throw so the engine falls back
    /// to the code layer (the call shows "Code only") and a re-check stays waiting for the next sync.
    private func withRetry<T>(_ body: () async throws -> T) async throws -> T {
        var attempt = 0
        while true {
            do { return try await body() }
            catch {
                let text = "\(error)"
                let transient = ["429", "500", "503", "RESOURCE_EXHAUSTED", "UNAVAILABLE", "high demand"].contains { text.contains($0) }
                guard attempt < 2, transient else { throw error }
                try await Task.sleep(nanoseconds: UInt64(1_500_000_000 * pow(2.5, Double(attempt))))
                attempt += 1
            }
        }
    }
}

/// Fixture replay when a recording matches the exact prompt, else Mock. Always labelled.
final class OfflineProvider: InferenceProvider {
    let name = "MOCK"
    let fixtures: FixtureProvider?; let mock: MockProvider
    init(fixtures: FixtureProvider?, mock: MockProvider) { self.fixtures = fixtures; self.mock = mock }
    func call(prompt: String, note: String, mode: InferenceMode) async throws -> InferenceResult {
        if let f = fixtures, f.has(prompt) { return try await f.call(prompt: prompt, note: note, mode: mode) }
        return try await mock.call(prompt: prompt, note: note, mode: mode)
    }
    func cloud(_ payload: MaskedText, kind: CloudKind, image: ImagePart?) async throws -> InferenceResult {
        if let f = fixtures, f.has(payload.value, cloud: true) { return try await f.cloud(payload, kind: kind, image: image) }
        return try await mock.cloud(payload, kind: kind, image: image)
    }
}
