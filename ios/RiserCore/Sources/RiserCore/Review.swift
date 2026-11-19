import Foundation

public struct ReviewFinding { public let id, comp, loc, cls, rule, text, note: String; public let rev: Int; public let guardState: String
    public init(id: String, comp: String, loc: String, cls: String, rule: String, text: String, note: String, rev: Int, guardState: String) { self.id = id; self.comp = comp; self.loc = loc; self.cls = cls; self.rule = rule; self.text = text; self.note = note; self.rev = rev; self.guardState = guardState } }
public struct HistoryItem { public let id, inspectionDate, rule, cls, component, location, text, status: String
    public init(id: String, inspectionDate: String, rule: String, cls: String, component: String, location: String, text: String, status: String) { self.id = id; self.inspectionDate = inspectionDate; self.rule = rule; self.cls = cls; self.component = component; self.location = location; self.text = text; self.status = status } }
public struct ReviewItem: Equatable { public let findingId, action: String; public let proposedClass, proposedRule, repeatOf, duplicateOf, cite: String?; public let reason: String }
public struct ReviewDoc: Equatable { public let kind, summary: String; public let greenTagAllowed: Bool?; public let items: [ReviewItem] }
public struct Proposal: Equatable { public let findingId, type: String; public let from, to: String?; public let escalation, adviceOnly: Bool; public var stale: Bool; public let cite: String?; public let reason, label: String
    public init(findingId: String, type: String, from: String?, to: String?, escalation: Bool, adviceOnly: Bool, stale: Bool, cite: String?, reason: String, label: String) { self.findingId = findingId; self.type = type; self.from = from; self.to = to; self.escalation = escalation; self.adviceOnly = adviceOnly; self.stale = stale; self.cite = cite; self.reason = reason; self.label = label } }
public struct Escalation: Equatable { public let from, to, at, by: String }
public struct FindingState: Equatable { public var cls, rule: String; public var rev: Int; public let foundAt: String; public var repeatOf: String?; public var escalations: [Escalation]; public var deadlines: Deadlines
    public init(cls: String, rule: String, rev: Int, foundAt: String, repeatOf: String?, escalations: [Escalation], deadlines: Deadlines) { self.cls = cls; self.rule = rule; self.rev = rev; self.foundAt = foundAt; self.repeatOf = repeatOf; self.escalations = escalations; self.deadlines = deadlines } }
public struct AcceptResult { public let ok: Bool; public let state: FindingState; public let reason: String? }
public struct FindingRef { public let rev: Int; public let cls, rule: String; public init(rev: Int, cls: String, rule: String) { self.rev = rev; self.cls = cls; self.rule = rule } }

/// Cloud review: masked payloads, proposals with staleness, accept flow that never lowers or resets (sections 7.7, 9.2).
public final class Review {
    let spec: Spec; let mask: Mask; let dl: DeadlineCalc
    let actions = ["CONFIRM", "CHANGE_CLASS", "CHANGE_RULE", "FLAG_REPEAT", "FLAG_DUPLICATE", "ADD_NOTE"]
    public init(_ spec: Spec) { self.spec = spec; mask = Mask(spec); dl = DeadlineCalc(spec) }
    public func rulePackText() -> String { spec.rules.map { "\($0.id)|\($0.cls)|\($0.component)|\($0.summary)|cite: \($0.cite)" }.joined(separator: "\n") }
    public func deadlineText(_ j: String = "FL") -> String {
        let t = spec.deadlines[j]!, g = spec.deadlines["greenTagRule"]!
        return ["impairment", "critical", "noncritical", "observation"].map { c in let r = t[c]!; return "\(c): tag \(r["tag"]!.str!); owner \(r["ownerText"]?.str ?? "none"); AHJ \(r["ahjText"]?.str ?? "none")" }.joined(separator: "\n") + "\n\(g["text"]!.str!) (\(g["cite"]!.str!))."
    }
    func fill(_ tpl: String, _ slots: [String: String]) -> String { Notices.fill(tpl, slots.mapValues { Optional($0) }, pattern: "\\{\\{([A-Z_]+)\\}\\}", blank: { _ in "" }) }
    func m(_ s: String) -> String { mask.run(s).text.value }
    public func secondOpinionPayload(_ f: ReviewFinding, context: String, company: [CompanyRule], jurisdiction j: String = "FL") -> MaskedText {
        .trusted(fill(spec.secondOpinionTemplate, ["JURISDICTION": j, "RULEPACK_FULL": rulePackText(), "DEADLINES": deadlineText(j),
            "COMPANY_RULES": company.isEmpty ? "none" : m(company.map { "- \"\($0.pattern)\" -> \($0.ruleId) (\($0.correctedClass)): \($0.reason)" }.joined(separator: "\n")),
            "CONTEXT": context, "NOTE": m(f.note),
            "FINDING": m(JSON.object([("id", .string(f.id)), ("comp", .string(f.comp)), ("loc", .string(f.loc)), ("cls", .string(f.cls)), ("rule", .string(f.rule)), ("text", .string(f.text))]).description)]))
    }
    public func closeCheckPayload(_ fs: [ReviewFinding], history: [HistoryItem], context: String, company: [CompanyRule], jurisdiction j: String = "FL") -> MaskedText {
        .trusted(fill(spec.closeCheckTemplate, ["JURISDICTION": j, "RULEPACK_FULL": rulePackText(), "DEADLINES": deadlineText(j),
            "COMPANY_RULES": company.isEmpty ? "none" : m(company.map { "- \"\($0.pattern)\" -> \($0.ruleId) (\($0.correctedClass))" }.joined(separator: "\n")), "CONTEXT": context,
            "HISTORY": m(JSON.array(history.map { .object([("id", .string($0.id)), ("date", .string($0.inspectionDate)), ("rule", .string($0.rule)), ("class", .string($0.cls)), ("component", .string($0.component)), ("location", .string($0.location)), ("text", .string($0.text)), ("status", .string($0.status))]) }).description),
            "REPORT": m(JSON.array(fs.map { .object([("id", .string($0.id)), ("comp", .string($0.comp)), ("loc", .string($0.loc)), ("cls", .string($0.cls)), ("rule", .string($0.rule)), ("text", .string($0.text))]) }).description)]))
    }
    public struct Parsed { public let ok: Bool; public let doc: ReviewDoc?; public let errors: [String] }
    public func parse(_ raw: String) -> Parsed {
        guard let a = raw.firstIndex(of: "{"), let b = raw.lastIndex(of: "}"), a <= b else { return Parsed(ok: false, doc: nil, errors: ["no JSON object"]) }
        guard let o = try? JSON.parse(String(raw[a...b])) else { return Parsed(ok: false, doc: nil, errors: ["invalid JSON"]) }
        guard let kind = o["kind"]?.str, kind == "SECOND_OPINION" || kind == "CLOSE_CHECK" else { return Parsed(ok: false, doc: nil, errors: ["bad kind"]) }
        var errors: [String] = [], items: [ReviewItem] = []
        for (i, x) in (o["items"]?.arr ?? []).enumerated() {
            guard case .object = x, let fid = x["findingId"]?.str, let act = x["action"]?.str, actions.contains(act) else { errors.append("items[\(i)]: invalid"); continue }
            if let pc = x["proposedClass"], !pc.isNull, !(spec.enumValues("cls").contains(pc.str ?? "\u{0}")) { errors.append("items[\(i)]: bad class"); continue }
            let reason: String = { if let r = x["reason"], !r.isNull { return r.str ?? r.description }; return "" }()
            items.append(ReviewItem(findingId: fid, action: act, proposedClass: x["proposedClass"]?.str, proposedRule: x["proposedRule"]?.str, repeatOf: x["repeatOf"]?.str, duplicateOf: x["duplicateOf"]?.str, cite: x["cite"]?.str, reason: reason))
        }
        return Parsed(ok: errors.isEmpty, doc: ReviewDoc(kind: kind, summary: o["summary"]?.str ?? "", greenTagAllowed: o["greenTagAllowed"]?.bool, items: items), errors: errors)
    }
    public func proposals(_ doc: ReviewDoc, findings: [String: FindingRef], baseRevs: [String: Int]) -> [Proposal] {
        var out: [Proposal] = []
        for it in doc.items {
            guard let f = findings[it.findingId] else { continue }
            let stale = baseRevs[it.findingId].map { $0 != f.rev } ?? false
            func p(_ t: String, _ from: String?, _ to: String?, _ esc: Bool, _ adv: Bool, _ label: String) -> Proposal { Proposal(findingId: it.findingId, type: t, from: from, to: to, escalation: esc, adviceOnly: adv, stale: stale, cite: it.cite, reason: it.reason, label: label) }
            if it.action == "CHANGE_CLASS", let pc = it.proposedClass, pc != f.cls {
                let up = SEVERITY[pc]! > SEVERITY[f.cls]!
                out.append(p("CLASS", f.cls, pc, up, !up, up ? "Escalated by cloud review" : "Cloud suggests a lower class (advice only)"))
            } else if it.action == "CHANGE_RULE", let pr = it.proposedRule, let r = spec.rule(pr), pr != f.rule {
                let up = SEVERITY[r.cls]! >= SEVERITY[f.cls]!
                out.append(p("RULE", f.rule, r.id, SEVERITY[r.cls]! > SEVERITY[f.cls]!, !up, up ? "Rule line suggested by cloud review" : "Cloud suggests a lower-class rule (advice only)"))
            } else if it.action == "FLAG_REPEAT", let r = it.repeatOf { out.append(p("REPEAT", nil, r, false, false, "Repeat from prior inspection")) }
            else if it.action == "FLAG_DUPLICATE", let d = it.duplicateOf { out.append(p("DUPLICATE", nil, d, false, true, "Possible duplicate")) }
            else if it.action == "ADD_NOTE", !it.reason.isEmpty { out.append(p("NOTE", nil, nil, false, true, "Cloud review note")) }
        }
        return out
    }
    public func accept(_ s: FindingState, _ p: Proposal, now: String, jurisdiction j: String = "FL") -> AcceptResult {
        if p.stale { return AcceptResult(ok: false, state: s, reason: "stale: the finding changed after this review was requested") }
        if p.adviceOnly { return AcceptResult(ok: false, state: s, reason: "advice only: cloud review cannot lower a class") }
        var n = s
        if p.type == "CLASS", let to = p.to {
            if SEVERITY[to]! <= SEVERITY[s.cls]! { return AcceptResult(ok: false, state: s, reason: "not an escalation") }
            n.cls = to; n.rev += 1; n.deadlines = dl.escalate(s.deadlines, to, j, s.foundAt); n.escalations.append(Escalation(from: s.cls, to: to, at: now, by: "cloud review"))
            return AcceptResult(ok: true, state: n, reason: nil)
        }
        if p.type == "RULE", let to = p.to, let r = spec.rule(to) {
            let cls = SEVERITY[r.cls]! > SEVERITY[s.cls]! ? r.cls : s.cls
            n.rule = r.id; n.cls = cls; n.rev += 1
            if cls != s.cls { n.deadlines = dl.escalate(s.deadlines, cls, j, s.foundAt); n.escalations.append(Escalation(from: s.cls, to: cls, at: now, by: "cloud review")) }
            return AcceptResult(ok: true, state: n, reason: nil)
        }
        if p.type == "REPEAT", let to = p.to { n.repeatOf = to; n.rev += 1; return AcceptResult(ok: true, state: n, reason: nil) }
        return AcceptResult(ok: false, state: s, reason: "nothing to apply")
    }
    /// GREEN tag decided by code: never while a prior deficiency or impairment is still open (69A-46.041(4)(a)).
    public func greenTagAllowed(_ h: [HistoryItem], current: [String]) -> Bool { !h.contains { $0.status != "corrected" && $0.cls != "observation" } && !current.contains { $0 != "observation" } }
}
