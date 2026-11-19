package dev.riserscribe.app

import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** Full loop on the offline (Mock) provider: Route → Building → Walk → Review → Export. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = RiserApp::class)
class LoopTest {
    private lateinit var vm: MainViewModel
    private fun idle() = shadowOf(Looper.getMainLooper()).idle()

    @Before fun setup() {
        val app = ApplicationProvider.getApplicationContext<RiserApp>()
        vm = MainViewModel(app); vm.demoReset(); idle()
    }

    private fun start(): String { val b = vm.state.value.buildings.first { it.id == "b7" }; return vm.startInspection(b, b.systemType, b.occupancy, b.sprinklered) }

    @Test fun seedLoaded() {
        assertTrue(vm.state.value.buildings.any { it.alias == "Building 7, Harbor Commons" })
        assertEquals(3, vm.state.value.history.count { it.buildingId == "b7" })
        assertTrue(vm.providerLabel.startsWith("Offline"))
    }

    @Test fun impairmentCardClockAndQueuedReview() {
        val id = start()
        vm.capture(id, "main ctrl vlv clsd no tag"); idle()
        val f = vm.state.value.findings.single { it.inspectionId == id }
        assertEquals("impairment", f.cls); assertEquals("RED", f.tag)
        assertEquals("MOCK", f.provenance.source)
        assertTrue(f.ahjText!!.contains("72h"))
        assertEquals(72L * 3600 * 1000, java.time.Instant.parse(f.ahjDue).toEpochMilli() - java.time.Instant.parse(f.foundAt).toEpochMilli())
        val job = vm.state.value.jobs.single { it.findingId == f.id }
        assertFalse(job.approved); assertEquals("SECOND_OPINION", job.kind)
    }

    @Test fun normalStateNoteGivesNoImpairment() {
        val id = start()
        vm.capture(id, "aux drain verified closed after test"); idle()
        assertTrue(vm.state.value.findings.none { it.inspectionId == id && it.cls == "impairment" })
    }

    @Test fun ambiguousNeedsTechTap() {
        val id = start()
        vm.capture(id, "OS&Y cracked open"); idle()
        assertEquals("GUARD_CONFIRM", vm.ui.value.followUp?.followUp?.kind)
        vm.answerFollowUp("Restored"); idle()
        val fs = vm.state.value.findings.filter { it.inspectionId == id }
        assertTrue(fs.none { it.cls == "impairment" })
    }

    @Test fun maskedPayloadNeverHoldsCodes() {
        val id = start()
        vm.capture(id, "3 escs missing 2nd fl corridor. gate code 4471 call 305-555-0142"); idle()
        vm.state.value.jobs.forEach { assertFalse(it.maskedPayload.contains("4471")); assertFalse(it.maskedPayload.contains("305-555-0142")) }
    }

    @Test fun closeCheckFlagsRepeatAcceptKeepsClockSignOffExport() {
        val id = start()
        vm.capture(id, "2nd fl e corridor 3 escs missing by rm 214"); idle()
        val f = vm.state.value.findings.single { it.inspectionId == id }
        vm.queueCloseCheck(id)
        val job = vm.state.value.jobs.single { it.kind == "CLOSE_CHECK" }
        assertTrue(job.maskedPayload.contains("h-2025-1"))
        vm.approveJob(job.id); idle()
        val p = vm.state.value.proposals.single { it.type == "REPEAT" }
        assertEquals("h-2025-1", p.to)
        assertEquals(false, vm.inspection(id)!!.greenTagAllowed)
        val due = f.ahjDue
        vm.acceptProposal(p.id); idle()
        val f2 = vm.state.value.findings.single { it.id == f.id }
        assertEquals("h-2025-1", f2.repeatOf); assertEquals(due, f2.ahjDue); assertEquals(f.rev + 1, f2.rev)
        vm.signOff(id)
        val csv = vm.csv(id)
        assertTrue(csv.lines()[0].startsWith("finding_id,building"))
        assertTrue(csv.contains("NC-ESC-01")); assertTrue(csv.contains(",yes"))
        assertEquals(2, vm.noticesFor(id).size)
    }

    @Test fun staleProposalRefused() {
        val id = start()
        vm.capture(id, "2nd fl e corridor 3 escs missing"); idle()
        val f = vm.state.value.findings.single { it.inspectionId == id }
        vm.queueCloseCheck(id); vm.approveJob(vm.state.value.jobs.single { it.kind == "CLOSE_CHECK" }.id); idle()
        vm.editText(f.id, "Three escutcheons missing, east corridor")
        val p = vm.state.value.proposals.single { it.type == "REPEAT" }
        vm.acceptProposal(p.id); idle()
        assertEquals("STALE", vm.state.value.proposals.single { it.id == p.id }.status)
        assertNull(vm.state.value.findings.single { it.id == f.id }.repeatOf)
    }

    @Test fun seniorCorrectionBecomesCompanyRuleAndReachesNextPrompt() {
        val id = start()
        vm.setRole("senior")
        vm.capture(id, "fdc caps missing east side"); idle()
        val f = vm.state.value.findings.single { it.inspectionId == id }
        val before = vm.state.value.companyRules.size
        vm.correct(f.id, "CR-FDC-01", "Our AHJ treats missing caps on this street as blocking")
        assertEquals(before + 1, vm.state.value.companyRules.size)
        val app = ApplicationProvider.getApplicationContext<RiserApp>()
        val rules = vm.state.value.companyRules.map { dev.riserscribe.core.CompanyRule(it.id, it.component, it.pattern, it.correctedClass, it.ruleId, it.reason) }
        val p = app.capture.prompts.build("fdc caps missing west side", dev.riserscribe.core.ContextHeader("wet", "light", "full"), rules)
        assertTrue(p.text.contains("CR-FDC-01 (critical)"))
        assertEquals("OK", p.budget.status)
    }
}
