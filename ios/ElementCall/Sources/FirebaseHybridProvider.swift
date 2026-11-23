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
        let session: GenerativeModelSession
        switch mode {
        case .onlyInCloud: session = ai.generativeModelSession(model: cloud)
        case .onlyOnDevice: session = ai.generativeModelSession(model: FirebaseAI.SystemLanguageModel.default)
        default: session = ai.generativeModelSession(model: HybridModel(primary: FirebaseAI.SystemLanguageModel.default, secondary: cloud))
        }
        let t0 = Date()
        // Output cap: about 20 tokens of codes are needed; decode is the slow part on device.
        let response = try await session.respond(to: prompt, options: .hybrid(
            gemini: GenerationConfig(temperature: 0.1, maxOutputTokens: maxOutputTokens, responseMIMEType: "application/json"),
            foundationModels: FirebaseAI.GenerationOptions(temperature: 0.1, maximumResponseTokens: maxOutputTokens)))
        let modelVersion = response.rawResponse.modelVersion
        // Provenance comes from the SDK response: the on-device model reports apple-foundation-models-...
        let onDevice = modelVersion.hasPrefix("apple-foundation-models")
        return InferenceResult(json: response.content, source: onDevice ? "ON_DEVICE" : "IN_CLOUD", modelId: modelVersion,
                               latencyMs: Int(Date().timeIntervalSince(t0) * 1000), bytesSent: onDevice ? 0 : prompt.utf8.count, providerName: "FIREBASE")
    }

    func cloud(_ payload: MaskedText, kind: CloudKind, image: ImagePart?) async throws -> InferenceResult {
        let name = kind == .compile ? routineModel : reviewModel
        let model = ai.generativeModel(modelName: name, generationConfig: GenerationConfig(temperature: 0.1, maxOutputTokens: 4096, responseMIMEType: "application/json"))
        let t0 = Date()
        let response: GenerateContentResponse
        if let img = image, kind == .recheck {
            response = try await model.generateContent(payload.value, InlineDataPart(data: img.data, mimeType: img.mimeType))
        } else {
            response = try await model.generateContent(payload.value)
        }
        return InferenceResult(json: response.text ?? "", source: "IN_CLOUD", modelId: name, latencyMs: Int(Date().timeIntervalSince(t0) * 1000),
                               bytesSent: payload.value.utf8.count + (image?.data.count ?? 0), providerName: "FIREBASE")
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
