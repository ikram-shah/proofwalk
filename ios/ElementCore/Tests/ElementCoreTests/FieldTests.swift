import XCTest
@testable import ElementCore

/// The offline field flow on the shared seed: route, cards, live checklist, mock call, local queue, edit, record check.
final class FieldTests: XCTestCase {
    static let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../../../..").standardized
    let engine = Engine(GoldenTests.spec)

    func testOfflineElementFlow() async throws {
        var s = try FieldState.fromSeed(String(contentsOf: FieldTests.root.appendingPathComponent("web/app/public/seed.json"), encoding: .utf8))
        XCTAssertEqual(s.route.map { $0.id }, ["33-0142", "33-0177", "33-0201", "33-0233"])
        let input = try XCTUnwrap(s.cardInput("33-0142", "12"))
        XCTAssertEqual(input.last?.cs, 1)
        let card = try engine.caller.cards.compile("bridge", input)
        let note = "unsealed map cracking span 2 near north joint, 40 sf, widest 0.02 in"
        XCTAssertEqual(engine.live(card, note).primary, 6)
        let run = await engine.run(card: card, note: note, provider: MockProvider(engine.caller), attachments: ["photo", "scale"])
        let r = run.result
        s.add(CallRec(id: "c1", structureId: "33-0142", elementId: "12", pack: "bridge", note: note, attachments: ["photo", "scale"], defect: r.defect, cs: r.cs, q: r.q, unit: r.unit,
                      location: r.location, label: r.confidence.label, missing: r.checklist.filter { !$0.present }.map { $0.id }, source: run.inference!.source, modelId: run.inference!.modelId,
                      latencyMs: run.inference!.latencyMs, edited: false, rev: 0, createdAt: "2026-11-23T10:42:00.000Z", uploaded: false, recheck: nil, photoFile: nil))
        XCTAssertEqual(s.pendingUploads.count, 1)
        XCTAssertEqual(s.latestCalls("33-0142").first?.cs, 2)
        let issues = s.recordIssues(engine, "33-0142")
        XCTAssertEqual(issues.filter { $0.kind == "NOT_INSPECTED" }.count, 3)
        XCTAssertTrue(issues.allSatisfy { $0.kind != "UNEXPLAINED_CHANGE" })
        s.edit("c1", cs: 1, q: 40)
        XCTAssertEqual(s.calls[0].rev, 1); XCTAssertTrue(s.calls[0].edited)
        // The mock re-check disagrees with the hand-lowered call.
        let payload = engine.cloud.recheckPayload("bridge", s.fieldCall(s.calls[0]), note: note, history: [])
        let doc = engine.cloud.parseRecheck(try await MockProvider(engine.caller).cloud(payload, kind: .recheck, image: nil).json).doc
        XCTAssertEqual(Cloud.outcome(defect: s.calls[0].defect, cs: s.calls[0].cs, doc), "DISAGREE")
        // Round trip through Codable (the app persists this file).
        let back = try JSONDecoder().decode(FieldState.self, from: JSONEncoder().encode(s))
        XCTAssertEqual(back.calls, s.calls)
        // Cloud-compiled card JSON reads back into the same card text.
        let again = try XCTUnwrap(Card.from(card.json))
        XCTAssertEqual(engine.caller.cards.text(again), engine.caller.cards.text(card))
        XCTAssertTrue(try XCTUnwrap(s.bridge("33-0201")).record["B.C.08"]!.isEmpty)
    }

    /// The live pull of orgs/{org} replaces district data but keeps the phone's own calls; an empty pull changes nothing.
    func testMergeDistrictKeepsLocalCalls() throws {
        let text = try String(contentsOf: FieldTests.root.appendingPathComponent("web/app/public/seed.json"), encoding: .utf8)
        var s = try FieldState.fromSeed(text)
        s.add(CallRec(id: "c1", structureId: "33-0142", elementId: "12", pack: "bridge", note: "n", attachments: [], defect: nil, cs: 1, q: nil, unit: "sf",
                      location: nil, label: "READY", missing: [], source: "RULES", modelId: "code", latencyMs: 0, edited: false, rev: 0, createdAt: "2026-11-23T00:00:00.000Z",
                      uploaded: false, recheck: nil, photoFile: nil))
        let seed = try JSON.parse(text)
        let docs = (seed["docs"]?.obj ?? []).filter { !$0.0.contains("/history/") || $0.0.contains("33-0142") }
        let fresh = FieldState.fromDocs(orgId: "district-4", docs: docs)
        s.mergeDistrict(fresh)
        XCTAssertEqual(s.calls.count, 1)
        XCTAssertEqual(s.route.count, 4)
        XCTAssertTrue(s.history.allSatisfy { $0.structureId == "33-0142" })
        let before = s.history.count
        s.mergeDistrict(FieldState())
        XCTAssertEqual(s.history.count, before)
    }

    /// Same case as web/core's "draftVisit for the video's bridge" test: widths across the years, the joint repair first.
    func testDraftVisitStoryRd() throws {
        let calls = [VisitCall(elementId: "215", cs: 3, q: 25, note: "Abutment one, vertical cracks, about 25 ft. Widest is 0.06 in.", defect: nil),
                     VisitCall(elementId: "300", cs: 2, q: 8, note: "North joint, seal torn, dripping onto the bearings.", defect: nil),
                     VisitCall(elementId: "310", cs: 2, q: 1, note: "Bearings, rust staining, no section loss.", defect: nil)]
        let hist = [PartCycle(elementId: "215", cycle: LastCycle(year: 2022, cs: 2, qty: 10, defect: nil, note: "Hairline vertical cracks at abutment 1.")),
                    PartCycle(elementId: "215", cycle: LastCycle(year: 2024, cs: 2, qty: 15, defect: nil, note: "Vertical cracks at abutment 1, about 0.02 in.")),
                    PartCycle(elementId: "300", cycle: LastCycle(year: 2024, cs: 2, qty: 8, defect: nil, note: "Joint dripping."))]
        let v = engine.cloud.draftVisit("bridge", calls: calls, history: hist, issues: [])
        XCTAssertTrue(v.changes.first { $0.elementId == "215" }?.text.contains("Widest crack: hairline in 2022, 0.02 in in 2024, 0.06 in today.") ?? false)
        XCTAssertEqual(v.repairs.map { $0.elementId }, ["300", "215", "310"])
        XCTAssertEqual(v.repairs.first?.action, "Reseal the joint")
        XCTAssertEqual(v.repairs.first?.when, "SOON")
    }

    /// Same cases as web/core: only a leaking joint is a cause, and a Severe part ranks before the cause.
    func testDraftVisitLeakOnly() throws {
        let below = VisitCall(elementId: "215", cs: 3, q: 26, note: "Cracks wider, dry, look like settlement", defect: "1130")
        for joint in [VisitCall(elementId: "300", cs: 2, q: 20, note: "Debris in the joint, seal intact", defect: "2350"),
                      VisitCall(elementId: "300", cs: 2, q: 20, note: "Seal torn, no water below", defect: nil)] {
            let v = engine.cloud.draftVisit("bridge", calls: [joint, below], history: [], issues: [])
            XCTAssertTrue(v.links.isEmpty)
            XCTAssertEqual(v.repairs.first?.elementId, "215")
        }
        let calls = [VisitCall(elementId: "300", cs: 2, q: 12, note: "Seal torn, leaking onto the girder end", defect: "2310"),
                     VisitCall(elementId: "109", cs: 4, q: 12, note: "Large spall, two strands broken", defect: "1080")]
        let v = engine.cloud.draftVisit("bridge", calls: calls, history: [], issues: [])
        XCTAssertEqual(v.links.first?.elements, ["300", "109"])
        XCTAssertEqual(v.repairs.map { $0.elementId }, ["109", "300"])
        XCTAssertEqual(v.repairs.map { $0.when }, ["NOW", "NOW"])
    }

    /// Same case as web/core's draftVisit test: the deck trend, the joint over the bearing, and the repair order.
    func testDraftVisitMatchesWeb() throws {
        let calls = [VisitCall(elementId: "12", cs: 2, q: 40, note: "", defect: nil), VisitCall(elementId: "300", cs: 3, q: 20, note: "Seal torn, leaking", defect: nil), VisitCall(elementId: "310", cs: 2, q: 1, note: "", defect: nil)]
        let hist = [PartCycle(elementId: "12", cycle: LastCycle(year: 2020, cs: 1, qty: 0, defect: nil, note: "")), PartCycle(elementId: "12", cycle: LastCycle(year: 2022, cs: 1, qty: 0, defect: nil, note: "")),
                    PartCycle(elementId: "300", cycle: LastCycle(year: 2022, cs: 2, qty: 10, defect: nil, note: ""))]
        let v = engine.cloud.draftVisit("bridge", calls: calls, history: hist, issues: [])
        XCTAssertEqual(v.changes.first { $0.elementId == "12" }?.dir, "WORSE")
        XCTAssertTrue(v.changes.first { $0.elementId == "12" }?.text.contains("Good in 2020") ?? false)
        XCTAssertEqual(v.links.first?.elements.first, "300")
        XCTAssertEqual(v.repairs.first?.elementId, "300")
        XCTAssertEqual(v.repairs.first?.when, "SOON")
        XCTAssertEqual(VisitReport.fromStored(v.stored), v)
        XCTAssertEqual(Cloud.visitHistory([hist[1], hist[0]]).map { $0.note }, ["[12] ", "[12] "])
        let parsed = engine.cloud.parseVisit(#"{"issues":[],"narrative":"n","changes":[{"elementId":"12","dir":"UP","text":"t"}],"repairs":[{"elementId":"12","action":"a","when":"LATER"}]}"#)
        XCTAssertEqual(parsed.report?.changes.first?.dir, "SAME"); XCTAssertEqual(parsed.report?.repairs.first?.when, "PLAN")
        XCTAssertNil(engine.cloud.parseVisit("nope").report)
        let tagged = engine.cloud.parseVisit(#"{"issues":[],"narrative":"n","changes":[{"elementId":"12","dir":"WORSE","text":"[12] No cracking in 2024, map cracking today."}],"links":[{"elements":["300","12"],"text":"Leak at [300] stains the deck [12] below."}],"repairs":[{"elementId":"300","action":"[300] Reseal the joint","when":"NOW"}]}"#).report
        XCTAssertEqual(tagged?.changes.first?.text, "No cracking in 2024, map cracking today.")
        XCTAssertEqual(tagged?.links.first?.text, "Leak at stains the deck below.")
        XCTAssertEqual(tagged?.repairs.first?.action, "Reseal the joint")
        let named = engine.cloud.parseVisit(#"{"issues":[],"narrative":"n","links":[{"elements":["300","12"],"text":"Leaking joint at element 300 above span 2 is causing map cracking in the deck at element 12."},{"elements":["300","310"],"text":"Dripping at the north joint in element 300 is causing staining on the bearing pads below in element 310."}]}"#).report
        XCTAssertEqual(named?.links.map { $0.text }, ["Leaking joint above span 2 is causing map cracking in the deck.", "Dripping at the north joint is causing staining on the bearing pads below."])
    }

    /// Done with this bridge: one visit per bridge, waiting until its report comes back.
    func testFinishVisit() throws {
        var s = try FieldState.fromSeed(String(contentsOf: FieldTests.root.appendingPathComponent("web/app/public/seed.json"), encoding: .utf8))
        s.finish("33-0142", at: "2026-11-25T10:00:00.000Z"); s.finish("33-0142", at: "2026-11-25T11:00:00.000Z")
        XCTAssertEqual(s.visits.count, 1); XCTAssertEqual(s.waitingVisits.count, 1)
        s.updateVisit("33-0142") { $0.reportJSON = "{}"; $0.reportBy = "code" }
        XCTAssertTrue(s.waitingVisits.isEmpty)
    }
}
