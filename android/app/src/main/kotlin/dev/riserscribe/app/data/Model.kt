package dev.riserscribe.app.data

import kotlinx.serialization.Serializable

@Serializable data class Building(val id: String, val alias: String, val systemType: String, val occupancy: String, val sprinklered: String, val jurisdiction: String = "FL", val routeOrder: Int = 0)
@Serializable data class HistoryRec(val id: String, val buildingId: String, val inspectionDate: String, val rule: String, val cls: String, val component: String, val location: String, val text: String, val status: String)
@Serializable data class Inspection(
    val id: String, val buildingId: String, val systemType: String, val occupancy: String, val sprinklered: String, val startedAt: String,
    val status: String = "IN_PROGRESS", val signedOffAt: String? = null, val greenTagAllowed: Boolean? = null, val closeCheckSummary: String? = null,
)
@Serializable data class Provenance(val source: String, val model: String, val latencyMs: Long, val bytesSent: Int, val masked: Boolean, val provider: String)
@Serializable data class EscRec(val from: String, val to: String, val at: String, val by: String)
@Serializable data class FindingRec(
    val id: String, val inspectionId: String, val captureId: String, val note: String,
    val comp: String, val loc: String, val cls: String, val modelClass: String?, val rule: String, val text: String, val ask: String?,
    val guardState: String, val guardRaised: Boolean, val fromGuard: Boolean, val guardTrigger: String?, val techConfirmed: Boolean = false,
    val label: String, val checks: Map<String, Boolean>, val rev: Int = 0, val provenance: Provenance,
    val foundAt: String, val tag: String, val ownerDue: String?, val ownerText: String?, val ahjDue: String?, val ahjText: String?, val cite: String?,
    val repeatOf: String? = null, val escalations: List<EscRec> = emptyList(), val createdAt: String,
)
@Serializable data class JobRec(val id: String, val inspectionId: String, val kind: String, val findingId: String?, val baseRev: Int, val maskedPayload: String, val approved: Boolean = false, val status: String = "QUEUED", val error: String? = null, val createdAt: String)
@Serializable data class ProposalRec(
    val id: String, val jobId: String, val findingId: String, val type: String, val from: String?, val to: String?, val escalation: Boolean,
    val adviceOnly: Boolean, val stale: Boolean, val cite: String?, val reason: String, val label: String, val status: String = "PENDING", val baseRev: Int,
)
@Serializable data class CompanyRuleRec(val id: String, val component: String, val pattern: String, val correctedClass: String, val ruleId: String, val reason: String, val author: String, val createdAt: String)
@Serializable data class Counters(val onDevice: Int = 0, val cloud: Int = 0, val mock: Int = 0, val fixture: Int = 0)
@Serializable data class AppState(
    val buildings: List<Building> = emptyList(), val history: List<HistoryRec> = emptyList(), val inspections: List<Inspection> = emptyList(),
    val findings: List<FindingRec> = emptyList(), val jobs: List<JobRec> = emptyList(), val proposals: List<ProposalRec> = emptyList(),
    val companyRules: List<CompanyRuleRec> = emptyList(), val role: String = "tech", val counters: Counters = Counters(), val teaserShown: Boolean = false,
)
