import FirebaseAILogic
import Foundation
import RiserCore

/// Real Firebase AI Logic hybrid calls on iOS (section 9.5).
/// Structuring: HybridModel(primary: Apple Foundation Models on-device, secondary: cloud Gemini), a fresh session per call
/// because a session keeps history. Review: cloud-only session, MaskedText only.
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
        case .unavailable(.appleIntelligenceNotEnabled): return "Apple Intelligence is off. Using cloud fallback."
        case .unavailable(.deviceNotEligible): return "This device has no on-device model. Using cloud fallback."
        case .unavailable(.modelNotReady): return "On-device model is still downloading. Using cloud fallback."
        case .unavailable: return "On-device model unavailable. Using cloud fallback."
        }
    }

    func structure(prompt: String, note: String, mode: InferenceMode) async throws -> InferenceResult {
        let cloud = ai.geminiModel(name: routineModel)
        let session: GenerativeModelSession
        switch mode {
        case .onlyInCloud: session = ai.generativeModelSession(model: cloud)
        case .onlyOnDevice: session = ai.generativeModelSession(model: FirebaseAI.SystemLanguageModel.default)
        default: session = ai.generativeModelSession(model: HybridModel(primary: FirebaseAI.SystemLanguageModel.default, secondary: cloud))
        }
        let t0 = Date()
        // Output cap (D6): cloud via GenerationConfig, on-device via GenerationOptions. To-verify on a Mac (HUMAN_TODO H8).
        let response = try await session.respond(to: prompt, options: .hybrid(
            gemini: GenerationConfig(temperature: 0.1, maxOutputTokens: maxOutputTokens, responseMIMEType: "application/json"),
            foundationModels: FirebaseAI.GenerationOptions(temperature: 0.1, maximumResponseTokens: maxOutputTokens)))
        let modelVersion = response.rawResponse.modelVersion
        // Provenance comes from the SDK response (D8): the on-device model reports apple-foundation-models-system-language-model.
        let onDevice = modelVersion.hasPrefix("apple-foundation-models")
        return InferenceResult(json: response.content, source: onDevice ? "ON_DEVICE" : "IN_CLOUD", modelId: modelVersion,
                               latencyMs: Int(Date().timeIntervalSince(t0) * 1000), bytesSent: onDevice ? 0 : prompt.utf8.count, providerName: "FIREBASE")
    }

    func review(_ masked: MaskedText, kind: ReviewKind) async throws -> InferenceResult {
        let session = ai.generativeModelSession(model: ai.geminiModel(name: reviewModel))
        let t0 = Date()
        let response = try await session.respond(to: masked.value)
        return InferenceResult(json: response.content, source: "IN_CLOUD", modelId: response.rawResponse.modelVersion,
                               latencyMs: Int(Date().timeIntervalSince(t0) * 1000), bytesSent: masked.value.utf8.count, providerName: "FIREBASE")
    }
}
