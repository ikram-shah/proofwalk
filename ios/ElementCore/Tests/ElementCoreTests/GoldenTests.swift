import XCTest
@testable import ElementCore

/// Runs the shared golden vectors in /spec/golden. Same inputs, same expected outputs as TypeScript and Kotlin.
final class GoldenTests: XCTestCase {
    static let specDir = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../../../../spec").standardized
    static let spec = try! Spec { try String(contentsOf: GoldenTests.specDir.appendingPathComponent($0), encoding: .utf8) }
    let engine = Engine(GoldenTests.spec)

    func s(_ v: String?) -> JSON { v.map { .string($0) } ?? .null }
    func n(_ v: Int) -> JSON { .number(Double(v)) }
    func card(_ i: JSON) -> Card { try! engine.caller.cards.compile(i["pack"]!.str!, CardInput.from(i["card"]!)) }
    func history(_ j: JSON?) -> [LastCycle] { (j?.arr ?? []).compactMap { LastCycle.from($0) } }

    func run(_ area: String, _ c: JSON) -> JSON {
        let i = c["input"]!
        switch area {
        case "fmt": return .object([("text", .string(fmt(i["value"]!.num!)))])
        case "tokens": return .object([("tokens", n(engine.prompts.estimate(i["text"]!.str!)))])
        case "mask": let r = engine.mask.run(i["text"]!.str!); return .object([("text", .string(r.text.value)), ("counts", .object(r.counts.map { ($0.key, n($0.value)) }))])
        case "evidence": let r = engine.caller.parser.parse(i["note"]!.str!); return .object([("measurements", .array(r.measurements.map { $0.json })), ("location", s(r.location))])
        case "card": let t = engine.caller.cards.text(card(i)); return .object([("text", .string(t)), ("tokens", n(engine.prompts.estimate(t)))])
        case "call":
            let model = i["modelRaw"]!.str.flatMap { parseCall($0).call }
            return engine.caller.call(card(i), i["note"]!.str!, model, attachments: i["attachments"]!.strings).json
        case "reading":
            let model = i["modelRaw"]!.str.flatMap { parseCall($0).call }
            let r = engine.caller.call(card(i), i["note"]!.str!, model)
            return .object([("cs", r.cs.map { n($0) } ?? .null), ("defect", s(r.defect)), ("label", .string(r.confidence.label)), ("ask", s(r.ask)), ("measurements", .array(r.measurements.map { $0.json }))])
        case "prompt":
            let p = engine.prompts.build(card(i), i["note"]!.str!)
            return .object([("text", .string(p.text)), ("budget", p.budget.json), ("defects", .array(p.card.defects.map { .string($0.id) }))])
        case "parse": return parseCall(i["raw"]!.str!).json
        case "mock": return MockProvider(engine.caller).mockCall(engine.prompts.build(card(i), i["note"]!.str!).text, i["note"]!.str!)
        case "mockCloud":
            let call = FieldCall.from(i["call"]!)
            return MockProvider(engine.caller).mockCloud(engine.cloud.recheckPayload(call.pack, call, note: i["note"]!.str!, history: []).value, CloudKind(rawValue: i["kind"]!.str!)!)
        case "recheck":
            let r = engine.cloud.parseRecheck(i["raw"]!.str!)
            let o = Cloud.outcome(defect: i["call"]!["defect"]?.str, cs: i["call"]!["cs"]?.int, r.doc)
            return .object([("ok", .bool(r.ok)), ("doc", r.doc?.json ?? .null), ("errors", .array(r.errors.map { .string($0) })), ("outcome", .string(o))])
        case "record":
            let els = i["elements"]!.arr!.map { RecordElement(id: $0["id"]!.str!, totalQty: $0["totalQty"]!.num!, unit: $0["unit"]!.str!, lastCs: $0["lastCs"]?.int) }
            let calls = i["calls"]!.arr!.map { RecordCall(elementId: $0["elementId"]!.str!, cs: $0["cs"]?.int, q: $0["q"]?.num, changeExplained: $0["changeExplained"]!.bool!) }
            let rec = Dictionary(i["record"]!.obj!.map { ($0.0, $0.1.str) }, uniquingKeysWith: { a, _ in a })
            return .object([("issues", .array(engine.records.check("bridge", elements: els, calls: calls, record: rec).map { $0.json }))])
        case "queue":
            if c["fn"]!.str! == "row" { return Records.queueRow(i["calls"]!.arr!.map { ($0["id"]!.str!, $0["outcome"]!.str!) }, issues: i["issues"]!.int!).json }
            return .object([("order", .array(engine.records.queueOrder(i["rows"]!.arr!.map { ($0["id"]!.str!, $0["status"]!.str!) }).map { .string($0) }))])
        case "payload":
            let kind = i["kind"]!.str!, pack = i["pack"]!.str!, a = i["a"]!, b = i["b"]!
            let text: MaskedText
            switch kind {
            case "recheck": let fc = FieldCall.from(a); text = engine.cloud.recheckPayload(pack, fc, note: b.str!, history: history(i["history"]))
            case "record":
                let bs = BridgeSummary(structureId: a["structureId"]!.str!, name: a["name"]!.str!, elements: a["elements"]!.arr!.map { ($0["id"]!.str!, $0["totalQty"]!.num!) },
                                       record: Dictionary(a["record"]!.obj!.map { ($0.0, $0.1.str) }, uniquingKeysWith: { x, _ in x }))
                text = engine.cloud.recordPayload(pack, bs, calls: b.arr!.map { (FieldCall.from($0), $0["note"]!.str!) }, history: history(i["history"]))
            default: text = engine.cloud.compilePayload(try! engine.caller.cards.compile(pack, CardInput.from(a)), history: history(b))
            }
            return .object([("text", .string(text.value))])
        case "csv": return .object([("csv", .string(Csv.toCsv(i["rows"]!.arr!.map { r in Dictionary(r.obj!.map { ($0.0, $0.1.str!) }, uniquingKeysWith: { a, _ in a }) })))])
        case "recordParse":
            let r = engine.cloud.parseRecord(i["raw"]!.str!)
            return .object([("ok", .bool(r.ok)), ("issues", .array(r.issues.map { $0.json })), ("narrative", .string(r.narrative)), ("errors", .array(r.errors.map { .string($0) }))])
        default: return .string("unknown area \(area)")
        }
    }

    func testAllGoldenVectors() throws {
        let dir = GoldenTests.specDir.appendingPathComponent("golden")
        let files = try FileManager.default.contentsOfDirectory(atPath: dir.path).filter { $0.hasSuffix(".json") && $0 != "inputs.json" }.sorted()
        var total = 0; var failures: [String] = []
        for f in files {
            let g = try JSON.parse(String(contentsOf: dir.appendingPathComponent(f), encoding: .utf8))
            let area = g["area"]!.str!
            for c in g["cases"]!.arr! {
                total += 1
                let got = run(area, c)
                if got != c["expected"]! { failures.append("\(area) \(c["id"]!.str!):\n  got      \(got)\n  expected \(c["expected"]!)") }
            }
        }
        XCTAssertGreaterThan(total, 100)
        XCTAssert(failures.isEmpty, "\(failures.count)/\(total) golden failures:\n" + failures.prefix(10).joined(separator: "\n"))
        print("golden: \(total - failures.count)/\(total) pass")
    }

    func testDemoFlow() async {
        let deck = try! engine.caller.cards.compile("bridge", CardInput(structureId: "33-0142", bridgeName: "County Rd 18", elementId: "12", totalQty: 4200, fractureCritical: false,
                                                                       last: LastCycle(year: 2024, cs: 1, qty: 0, defect: nil, note: "No cracking noted."), overrides: []))
        let a = engine.live(deck, "unsealed map cracking span 2 near north joint, about 40 sf")
        XCTAssertEqual(a.primary, 4)
        let r = await engine.run(card: deck, note: "map cracking span 2, 40 sf, 0.02 in", provider: MockProvider(engine.caller))
        XCTAssertEqual(r.inference?.source, "MOCK"); XCTAssertEqual(r.result.cs, 2); XCTAssertTrue(r.schemaValid)
    }
}
