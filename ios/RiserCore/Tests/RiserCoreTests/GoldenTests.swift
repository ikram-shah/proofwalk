import XCTest
@testable import RiserCore

/// Runs the shared golden vectors in /spec/golden. Same inputs, same expected outputs as TypeScript and Kotlin.
final class GoldenTests: XCTestCase {
    static let specDir = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../../../../spec").standardized
    let spec = try! Spec { try String(contentsOf: GoldenTests.specDir.appendingPathComponent($0), encoding: .utf8) }
    lazy var cap = Capture(spec); lazy var mask = Mask(spec); lazy var budget = Budget(spec); lazy var dl = DeadlineCalc(spec); lazy var notices = Notices(spec); lazy var review = Review(spec)

    func cases(_ area: String) throws -> [JSON] { try JSON.parse(String(contentsOf: GoldenTests.specDir.appendingPathComponent("golden/\(area).json"), encoding: .utf8))["cases"]!.arr! }
    func s(_ v: String?) -> JSON { v.map { .string($0) } ?? .null }
    func n(_ v: Int) -> JSON { .number(Double(v)) }
    func guardJ(_ g: GuardResult) -> JSON { .object([("state", .string(g.state)), ("spans", .array(g.spans.map { .object([("sentence", n($0.sentence)), ("state", .string($0.state)), ("subject", .string($0.subject)), ("trigger", .string($0.trigger)), ("qualifier", s($0.qualifier))]) }))]) }
    func noticeJ(_ x: Notice?) -> JSON { guard let x = x else { return .null }; var o: [(String, JSON)] = [("dueAt", .string(x.dueAt)), ("text", .string(x.text))]; if let st = x.status { o.append(("status", .string(st))) }; return .object(o) }
    func dlJ(_ d: Deadlines) -> JSON { .object([("supported", .bool(d.supported)), ("class", .string(d.cls)), ("tag", .string(d.tag)), ("owner", noticeJ(d.owner)), ("ahj", noticeJ(d.ahj)), ("cite", s(d.cite))]) }
    func findingOf(_ o: JSON) -> Finding { Finding(comp: o["comp"]!.str!, loc: o["loc"]!.str!, cls: o["cls"]!.str!, rule: o["rule"]!.str!, text: o["text"]!.str!, ask: o["ask"]?.str) }
    func propJ(_ p: Proposal) -> JSON { .object([("findingId", .string(p.findingId)), ("stale", .bool(p.stale)), ("cite", s(p.cite)), ("reason", .string(p.reason)), ("type", .string(p.type)), ("from", s(p.from)), ("to", s(p.to)), ("escalation", .bool(p.escalation)), ("adviceOnly", .bool(p.adviceOnly)), ("label", .string(p.label))]) }
    func propOf(_ o: JSON) -> Proposal { Proposal(findingId: o["findingId"]!.str!, type: o["type"]!.str!, from: o["from"]?.str, to: o["to"]?.str, escalation: o["escalation"]!.bool!, adviceOnly: o["adviceOnly"]!.bool!, stale: o["stale"]!.bool!, cite: o["cite"]?.str, reason: o["reason"]!.str!, label: o["label"]!.str!) }
    func histOf(_ o: JSON) -> HistoryItem { HistoryItem(id: o["id"]!.str!, inspectionDate: o["inspectionDate"]!.str!, rule: o["rule"]!.str!, cls: o["class"]!.str!, component: o["component"]!.str!, location: o["location"]!.str!, text: o["text"]!.str!, status: o["status"]!.str!) }

    func run(_ area: String, _ c: JSON) -> JSON {
        let i = c["input"]!
        switch area {
        case "guard": return guardJ(cap.guardr.run(i["note"]!.str!))
        case "mask": let r = mask.run(i["text"]!.str!); return .object([("text", .string(r.text.value)), ("counts", .object(r.counts.map { ($0.key, n($0.value)) }))])
        case "confidence":
            let r = cap.confidence.run(ConfidenceInput(schemaValid: i["schemaValid"]!.bool!, rule: i["rule"]!.str!, finalClass: i["finalClass"]!.str!, guardRaised: i["guardRaised"]!.bool!, span: i["span"]!.str!, guardState: i["guardState"]!.str!))
            return .object([("checks", .object(r.checks.map { ($0.0, .bool($0.1)) })), ("failed", n(r.failed)), ("label", .string(r.label)), ("secondOpinion", .bool(r.secondOpinion))])
        case "tokens": return .object([("tokens", n(budget.estimate(i["text"]!.str!)))])
        case "budget":
            let r = budget.plan(BudgetInput(system: i["system"]!.int!, context: i["context"]!.int!, note: i["note"]!.int!, rules: i["rules"]!.arr!.map { BudgetRule(tokens: $0["tokens"]!.int!, component: $0["component"]!.str!, cls: $0["class"]!.str!) },
                                            company: i["company"]!.arr!.map { $0.int! }, fewshot: i["fewshot"]!.arr!.map { $0.int! }, matchedComponents: i["matchedComponents"]!.strings))
            return .object([("status", .string(r.status)), ("total", n(r.total)), ("steps", .array(r.steps.map { .string($0) })), ("rulesKept", .array(r.rulesKept.map(n))), ("companyKept", n(r.companyKept)), ("fewshotKept", n(r.fewshotKept))])
        case "deadlines":
            switch c["fn"]!.str! {
            case "deadlines": return dlJ(dl.compute(i["cls"]!.str!, i["jurisdiction"]!.str!, i["foundAt"]!.str!, i["correctedAt"]?.str))
            case "escalate": return dlJ(dl.escalate(dl.compute(i["from"]!.str!, i["jurisdiction"]!.str!, i["foundAt"]!.str!), i["to"]!.str!, i["jurisdiction"]!.str!, i["foundAt"]!.str!))
            default: return .object([("text", .string(dl.countdown(i["dueAt"]!.str!, i["now"]!.str!)))])
            }
        case "csv": return .object([("csv", .string(Csv.toCsv(i["rows"]!.arr!.map { r in Dictionary(r.obj!.map { ($0.0, $0.1.str!) }, uniquingKeysWith: { a, _ in a }) })))])
        case "notice": let r = notices.notice(i["kind"]!.str!, Dictionary(i["slots"]!.obj!.map { ($0.0, $0.1.str) }, uniquingKeysWith: { a, _ in a })); return .object([("subject", .string(r.subject)), ("body", .string(r.body))])
        case "parse": let r = cap.parser.parse(i["raw"]!.str!); return .object([("ok", .bool(r.ok)), ("doc", .object([("f", .array(r.findings.map { $0.json }))])), ("errors", .array(r.errors.map { .string($0) }))])
        case "applyGuard": return .array(cap.applyGuard(i["findings"]!.arr!.map(findingOf), cap.guardr.run(i["note"]!.str!)).map { .object([("finding", $0.finding.json), ("guardState", .string($0.span?.state ?? "NONE")), ("raised", .bool($0.raised)), ("injected", .bool($0.injected))]) })
        case "followUp":
            guard let f = cap.chooseFollowUp(i["findings"]!.arr!.map { FollowUpInput(guardState: $0["guardState"]!.str!, loc: $0["loc"]!.str!, finalClass: $0["finalClass"]!.str!, ask: $0["ask"]?.str) }) else { return .null }
            return .object([("findingIndex", n(f.findingIndex)), ("kind", .string(f.kind)), ("question", .string(f.question)), ("chips", .array(f.chips.map { .string($0) }))])
        case "splitNote": return .object([("parts", .array(cap.prompts.splitNote(i["note"]!.str!, maxTokens: i["maxTokens"]!.int!).map { .string($0) }))])
        case "review": return reviewCase(c)
        default: return .string("unknown area")
        }
    }

    func reviewCase(_ c: JSON) -> JSON {
        let i = c["input"]!
        switch c["fn"]!.str! {
        case "proposals":
            let doc = review.parse(i["doc"]!.description).doc!
            let f = Dictionary(i["findings"]!.obj!.map { ($0.0, FindingRef(rev: $0.1["rev"]!.int!, cls: $0.1["cls"]!.str!, rule: $0.1["rule"]!.str!)) }, uniquingKeysWith: { a, _ in a })
            return .array(review.proposals(doc, findings: f, baseRevs: Dictionary(i["baseRevs"]!.obj!.map { ($0.0, $0.1.int!) }, uniquingKeysWith: { a, _ in a })).map(propJ))
        case "accept":
            let st = i["state"]!
            let s0 = FindingState(cls: st["cls"]!.str!, rule: st["rule"]!.str!, rev: st["rev"]!.int!, foundAt: st["foundAt"]!.str!, repeatOf: st["repeatOf"]?.str, escalations: [], deadlines: dl.compute(st["cls"]!.str!, "FL", st["foundAt"]!.str!))
            let r = review.accept(s0, propOf(i["proposal"]!), now: i["now"]!.str!)
            var o: [(String, JSON)] = [("ok", .bool(r.ok)), ("state", .object([("cls", .string(r.state.cls)), ("rule", .string(r.state.rule)), ("rev", n(r.state.rev)), ("foundAt", .string(r.state.foundAt)), ("repeatOf", s(r.state.repeatOf)),
                ("escalations", .array(r.state.escalations.map { .object([("from", .string($0.from)), ("to", .string($0.to)), ("at", .string($0.at)), ("by", .string($0.by))]) })), ("deadlines", dlJ(r.state.deadlines))]))]
            if let reason = r.reason { o.append(("reason", .string(reason))) }
            return .object(o)
        case "green": return .object([("allowed", .bool(review.greenTagAllowed(i["history"]!.arr!.map(histOf), current: i["currentClasses"]!.strings)))])
        default:
            let r = review.parse(i["raw"]!.str!)
            let doc: JSON = r.doc.map { d in .object([("kind", .string(d.kind)), ("summary", .string(d.summary)), ("greenTagAllowed", d.greenTagAllowed.map { .bool($0) } ?? .null),
                ("items", .array(d.items.map { .object([("findingId", .string($0.findingId)), ("action", .string($0.action)), ("proposedClass", s($0.proposedClass)), ("proposedRule", s($0.proposedRule)), ("repeatOf", s($0.repeatOf)), ("duplicateOf", s($0.duplicateOf)), ("cite", s($0.cite)), ("reason", .string($0.reason))]) }))]) } ?? .null
            return .object([("ok", .bool(r.ok)), ("doc", doc), ("errors", .array(r.errors.map { .string($0) }))])
        }
    }

    func testAllGoldenVectors() throws {
        var failures: [String] = []; var count = 0
        for area in ["guard", "mask", "confidence", "tokens", "budget", "deadlines", "csv", "notice", "parse", "applyGuard", "followUp", "splitNote", "review"] {
            for c in try cases(area) {
                count += 1
                let got = run(area, c)
                if got != c["expected"]! { failures.append("\(area)/\(c["id"]!.str!): got \(got)\n   want \(c["expected"]!)") }
            }
        }
        XCTAssert(failures.isEmpty, "golden failures (\(failures.count)/\(count)):\n" + failures.joined(separator: "\n"))
        XCTAssertGreaterThanOrEqual(count, 120)
    }

    func testSha256() { XCTAssertEqual(sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"); XCTAssertEqual(sha256(String(repeating: "a", count: 1000)), "41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3") }

    func testPromptAndMockMatchOtherPlatforms() async {
        let p = cap.prompts.build("3 escs missing 2nd fl corridor", ContextHeader("wet", "light", "full"))
        XCTAssertEqual(p.budget.status, "OK"); XCTAssertEqual(p.fewshotIds.first, "FS-01"); XCTAssertTrue(p.text.contains("NC-ESC-01|noncritical|sprinkler_head"))
        XCTAssertEqual(cap.prompts.contextLine(ContextHeader("dry", "ordinary_1", "partial")), "dry system, ordinary hazard 1, partially sprinklered")
        let f = MockProvider(spec).structureNote("2nd fl corridor 3 escs missing. fdc caps missing east wall. 5 yr internal not done")
        XCTAssertEqual(f["f"]!.arr!.map { $0["rule"]!.str! }, ["NC-ESC-01", "NC-FDC-01", "OBS-5YR-01"])
        let r = await cap.run("main ctrl vlv clsd no tag", ContextHeader("wet", "light", "full"), provider: MockProvider(spec))
        XCTAssertEqual(r.findings.first?.finalClass, "impairment")
        let amb = await cap.run("OS&Y cracked open", ContextHeader("wet", "light", "full"), provider: MockProvider(spec))
        XCTAssertEqual(amb.followUp?.kind, "GUARD_CONFIRM")
        let restored = await cap.run("OS&Y cracked open", ContextHeader("wet", "light", "full"), provider: MockProvider(spec), techAnswer: .restored)
        XCTAssertFalse(restored.findings.contains { $0.finalClass == "impairment" })
    }

    func testMaskedPayload() {
        let f = ReviewFinding(id: "f1", comp: "sprinkler_head", loc: "corridor", cls: "noncritical", rule: "NC-ESC-01", text: "escs missing", note: "gate code 4471 call 305-555-0142", rev: 0, guardState: "NONE")
        let p = review.secondOpinionPayload(f, context: "ctx", company: []).value
        XCTAssertFalse(p.contains("4471")); XCTAssertFalse(p.contains("305-555-0142")); XCTAssertTrue(p.contains("[CODE-1]"))
    }
}
