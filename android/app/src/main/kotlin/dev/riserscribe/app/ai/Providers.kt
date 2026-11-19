package dev.riserscribe.app.ai

import dev.riserscribe.core.*

/** Fixture when a recording exists for this exact prompt, else Mock. Used whenever live Firebase is not configured. */
class OfflineProvider(private val fixtures: FixtureProvider?, private val mock: MockProvider) : InferenceProvider {
    override val name = "OFFLINE"
    override suspend fun structure(prompt: String, note: String, mode: InferenceMode): InferenceResult =
        if (fixtures?.has(prompt) == true) fixtures.structure(prompt, note, mode) else mock.structure(prompt, note, mode)
    override suspend fun review(masked: MaskedText, kind: ReviewKind): InferenceResult =
        if (fixtures?.has(masked.value, review = true) == true) fixtures.review(masked, kind) else mock.review(masked, kind)
}
