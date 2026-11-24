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
}
