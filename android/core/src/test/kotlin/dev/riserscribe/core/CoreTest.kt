package dev.riserscribe.core

import kotlinx.coroutines.test.runTest
import org.junit.Assert.*
import org.junit.Test
import java.io.File

class CoreTest {
    private val spec = Spec { File(System.getProperty("rs.spec") ?: "../../spec", it).readText() }
    private val cap = Capture(spec)
    private val ctx = ContextHeader("wet", "light", "full")

    @Test fun sha256Vector() = assertEquals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", sha256("abc"))

    @Test fun promptFitsBudget() {
        val p = cap.prompts.build("3 escs missing 2nd fl corridor", ctx)
        assertEquals("OK", p.budget.status)
        assertTrue(p.budget.total < 4000)
        assertTrue(p.text.contains("NC-ESC-01|noncritical|sprinkler_head"))
        assertEquals("FS-01", p.fewshotIds[0])
        assertEquals("dry system, ordinary hazard 1, partially sprinklered", cap.prompts.contextLine(ContextHeader("dry", "ordinary_1", "partial")))
    }

    @Test fun guardInjectsImpairmentWhenModelReturnsNothing() = runTest {
        val empty = object : InferenceProvider {
            override val name = "MOCK"
            override suspend fun structure(prompt: String, note: String, mode: InferenceMode) = InferenceResult("{\"f\":[]}", "ON_DEVICE", "x", 1, 0, "MOCK")
            override suspend fun review(masked: MaskedText, kind: ReviewKind) = error("no")
        }
        val r = cap.run("main ctrl vlv clsd no tag", ctx, empty)
        assertEquals(1, r.findings.size); assertEquals("impairment", r.findings[0].finalClass); assertTrue(r.findings[0].fromGuard)
    }

    @Test fun ambiguousThenTechAnswer() = runTest {
        val m = MockProvider(spec)
        assertEquals("GUARD_CONFIRM", cap.run("OS&Y cracked open", ctx, m).followUp?.kind)
        assertEquals("RESTORED_OR_TEST", cap.run("OS&Y cracked open", ctx, m, techAnswer = TechGuardAnswer.RESTORED).guard.state)
    }

    @Test fun mockMatchesTypeScript() {
        val f = MockProvider(spec).structureNote("2nd fl corridor 3 escs missing. fdc caps missing east wall. 5 yr internal not done")
        assertEquals(listOf("NC-ESC-01", "NC-FDC-01", "OBS-5YR-01"), f["f"].toString().let { Regex("\"rule\":\"([A-Z0-9-]+)\"").findAll(it).map { m -> m.groupValues[1] }.toList() })
    }

    @Test fun fixtureReplay() = runTest {
        val k = fixtureKey("p1", "gemini-3.5-flash-lite", "PROMPT")
        val fp = FixtureProvider(listOf(FixtureRecord(k, "p1", "gemini-3.5-flash-lite", "IN_CLOUD", "{\"f\":[]}", 800)), "p1", "gemini-3.5-flash-lite", "gemini-3.8-flash")
        assertEquals("FIXTURE", fp.structure("PROMPT", "", InferenceMode.PREFER_ON_DEVICE).source)
        assertFalse(fp.has("OTHER"))
    }

    @Test fun maskOnlyProducesMaskedText() { assertEquals("gate code [CODE-1]", Mask(spec).run("gate code 4471").text.value) }
}
