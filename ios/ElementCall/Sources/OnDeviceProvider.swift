import ElementCore
import Foundation
import FoundationModels

/// Apple's on-device model called directly (FoundationModels), for builds without Firebase (no GoogleService-Info.plist, or
/// EC_AI_MODE=device). Same prompt, same 128-token floor and a fresh session per call as the Firebase hybrid path; the answer
/// is labelled ON_DEVICE because it is. There is no cloud here: the visit report is worked out in code and labelled as such.
final class AppleOnDeviceProvider: InferenceProvider {
    let name = "APPLE_ON_DEVICE"
    static var available: Bool { if case .available = SystemLanguageModel.default.availability { return true }; return false }
    /// Load the system model before the first note (opening a part), so the first rating doesn't pay for the load.
    /// Same system model the Firebase hybrid path calls first. Nothing leaves the phone.
    @MainActor static func prewarm() {
        guard available, !warmed else { return }
        warmed = true; LanguageModelSession().prewarm()
    }
    @MainActor private static var warmed = false

    func call(prompt: String, note: String, mode: InferenceMode) async throws -> InferenceResult {
        let session = LanguageModelSession()
        let t0 = Date()
        let r = try await session.respond(to: prompt, options: GenerationOptions(temperature: 0.1, maximumResponseTokens: FirebaseHybridProvider.deviceMinOutputTokens))
        return InferenceResult(json: r.content, source: "ON_DEVICE", modelId: "apple-foundation-models (direct)", latencyMs: Int(Date().timeIntervalSince(t0) * 1000), bytesSent: 0, providerName: name)
    }

    func cloud(_ payload: MaskedText, kind: CloudKind, image: ImagePart?) async throws -> InferenceResult {
        throw NSError(domain: "ProofWalk", code: 1, userInfo: [NSLocalizedDescriptionKey: "No cloud in this build"])
    }
}
