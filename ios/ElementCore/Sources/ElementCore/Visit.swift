import Foundation

// Visit report: the one cloud call per bridge visit (RECORD kind, record_check.txt). Mirrors web/core/src/cloud.ts
// (parseVisit, visitHistory, draftVisit). Extends the record check with what is changing across past inspections,
// links between parts and a ranked repair list.
public struct VisitChange: Codable, Hashable { public let elementId, dir, text: String }
public struct VisitLink: Codable, Hashable { public let elements: [String]; public let text: String }
public struct VisitRepair: Codable, Hashable { public let elementId, action, why, when: String }
public struct VisitReport: Codable, Equatable {
    public let changes: [VisitChange]; public let links: [VisitLink]; public let issues: [RecordIssue]; public let repairs: [VisitRepair]; public let narrative: String
    public init(changes: [VisitChange], links: [VisitLink], issues: [RecordIssue], repairs: [VisitRepair], narrative: String) {
        self.changes = changes; self.links = links; self.issues = issues; self.repairs = repairs; self.narrative = narrative
    }
    /// Stored on the phone as a JSON string (VisitRec.reportJSON).
    public var stored: String { (try? JSONEncoder().encode(self)).flatMap { String(data: $0, encoding: .utf8) } ?? "{}" }
    public static func fromStored(_ s: String?) -> VisitReport? { s.flatMap { try? JSONDecoder().decode(VisitReport.self, from: Data($0.utf8)) } }
}

/// A part's past inspection with the part it belongs to (the visit payload carries every part's history).
public struct PartCycle { public let elementId: String; public let cycle: LastCycle
    public init(elementId: String, cycle: LastCycle) { self.elementId = elementId; self.cycle = cycle } }

/// A rated part as the visit report reads it.
public struct VisitCall { public let elementId: String; public let cs: Int?; public let q: Double?; public let note: String; public let defect: String?
    public init(elementId: String, cs: Int?, q: Double?, note: String, defect: String?) { self.elementId = elementId; self.cs = cs; self.q = q; self.note = note; self.defect = defect } }

extension Cloud {
    public func parseVisit(_ raw: String) -> (ok: Bool, report: VisitReport?, errors: [String]) {
        guard let o = jsonObject(raw) else { return (false, nil, ["no JSON object"]) }
        let base = parseRecord(raw)
        let arr: (String) -> [JSON] = { o[$0]?.arr ?? [] }
        // Same as web/core parseVisit: drop "[12]" part tags and "at element 300" the model echoes from the history lines.
        let plain: (String) -> String = {
            $0.replacingOccurrences(of: #"(?i)\s*\[\d{1,4}\]\s*|\s*\b(?:(?:in|at|on|of|for)\s+)?(?:the\s+)?elements?\s+\d{1,4}\b"#, with: " ", options: .regularExpression)
                .replacingOccurrences(of: #"\s+([.,;:])"#, with: "$1", options: .regularExpression)
                .replacingOccurrences(of: #"\s{2,}"#, with: " ", options: .regularExpression).trimmingCharacters(in: .whitespaces)
        }
        let changes = arr("changes").compactMap { x -> VisitChange? in
            guard let e = x["elementId"]?.str, let t = x["text"]?.str else { return nil }
            let d = x["dir"]?.str ?? ""; return VisitChange(elementId: e, dir: ["WORSE", "BETTER", "SAME"].contains(d) ? d : "SAME", text: plain(t))
        }
        let links = arr("links").compactMap { x -> VisitLink? in
            guard let els = x["elements"]?.arr, let t = x["text"]?.str else { return nil }
            return VisitLink(elements: els.compactMap { $0.str }, text: plain(t))
        }
        let repairs = arr("repairs").compactMap { x -> VisitRepair? in
            guard let e = x["elementId"]?.str, let a = x["action"]?.str else { return nil }
            let w = x["when"]?.str ?? ""; return VisitRepair(elementId: e, action: plain(a), why: plain(x["why"]?.str ?? ""), when: ["NOW", "SOON", "PLAN"].contains(w) ? w : "PLAN")
        }
        return (base.errors.isEmpty, VisitReport(changes: changes, links: links, issues: base.issues, repairs: repairs, narrative: base.narrative), base.errors)
    }

    /// History for the visit payload: every past inspection of every part, each line tagged with the part id.
    public static func visitHistory(_ h: [PartCycle]) -> [LastCycle] {
        h.sorted { $0.elementId == $1.elementId ? $0.cycle.year < $1.cycle.year : $0.elementId < $1.elementId }
            .map { LastCycle(year: $0.cycle.year, cs: $0.cycle.cs, qty: $0.cycle.qty, defect: $0.cycle.defect, note: "[\($0.elementId)] \($0.cycle.note)") }
    }

    /// The visit report worked out in code from the same inputs, used when no model is connected (demo and tests).
    /// It finds the plain cases only: condition going up across cycles, a leaking joint over a worse part, the worst parts first.
    /// Widest crack across the years when the notes give it: " Widest crack: hairline in 2022, 0.02 in in 2024, 0.06 in today." Same as web/core crackTrend.
    public static func crackTrend(_ past: [(Int, String)], today: String) -> String {
        func w(_ n: String) -> String? {
            if n.range(of: "hairline", options: .caseInsensitive) != nil { return "hairline" }
            guard let r = n.range(of: #"(\d*\.\d+)\s*(?:in\b|inch|")"#, options: [.regularExpression, .caseInsensitive]) else { return nil }
            return String(n[r]).components(separatedBy: CharacterSet(charactersIn: "0123456789.").inverted).first { !$0.isEmpty }
        }
        guard today.range(of: "crack", options: .caseInsensitive) != nil else { return "" }
        let pts = (past.map { (w($0.1), "in \($0.0)") } + [(w(today), "today")]).compactMap { p in p.0.map { ($0, p.1) } }
        guard pts.count >= 2, pts.last?.1 == "today" else { return "" }
        return " Widest crack: " + pts.map { v, y in "\(v == "hairline" ? v : (v.hasPrefix(".") ? "0" + v : v) + " in") \(y)" }.joined(separator: ", ") + "."
    }

    public func draftVisit(_ packName: String, calls: [VisitCall], history: [PartCycle], issues: [RecordIssue]) -> VisitReport {
        guard let p = spec.packs[packName] else { return VisitReport(changes: [], links: [], issues: issues, repairs: [], narrative: "") }
        let word: (Int) -> String = { p.levels[String($0)] ?? String($0) }
        let name: (String) -> String = { id in
            var n = (p.element(id)?.name ?? id).components(separatedBy: ",")[0]
            if n.hasPrefix("Open ") { n.removeFirst(5) }
            n = n.components(separatedBy: "/")[0]
            return n.prefix(1).uppercased() + n.dropFirst()
        }
        func has(_ s: String, _ pattern: String) -> Bool { s.range(of: pattern, options: [.regularExpression, .caseInsensitive]) != nil }

        var changes: [VisitChange] = []
        for c in calls {
            guard let cs = c.cs, cs > 0 else { continue }
            let past = history.filter { $0.elementId == c.elementId }.map { $0.cycle }.sorted { $0.year < $1.year }
            guard let last = past.last else { continue }
            // Against the last inspection first; at the same condition, a quantity up by more than a fifth also counts as worse.
            let grew = c.q.map { last.qty > 0 && $0 > last.qty * 1.2 } ?? false
            let dir = cs > last.cs || (cs == last.cs && grew) ? "WORSE" : cs < last.cs ? "BETTER" : "SAME"
            let path = (past.map { "\(word($0.cs)) in \(String($0.year))" } + ["\(word(cs)) today"]).joined(separator: ", ")
            let more = dir == "WORSE" && cs == last.cs ? " More of it than in \(String(last.year))." : ""
            changes.append(VisitChange(elementId: c.elementId, dir: dir, text: "\(name(c.elementId)): \(path).\(more)\(Cloud.crackTrend(past.map { ($0.year, $0.note) }, today: c.note))"))
        }

        var links: [VisitLink] = []
        // Only a leaking joint puts water on the parts below it: leakage (2310), or no defect named and the note says it leaks.
        // A joint with debris only, or one the note calls dry, is no cause.
        func leaks(_ c: VisitCall) -> Bool {
            if c.defect == "2310" { return true }
            guard (c.defect ?? "").isEmpty else { return false }
            return has(c.note, "\\b(leak\\w*|water|wet|drip\\w*|seep\\w*)\\b") && !has(c.note, "\\b(no|not|without)\\s+(\\w+\\s+)?(leak\\w*|water|wet|drip\\w*|seep\\w*)\\b")
        }
        if let joint = calls.first(where: { has(name($0.elementId), "joint") && ($0.cs ?? 0) >= 2 && leaks($0) }) {
            let below = calls.filter { $0.elementId != joint.elementId && ($0.cs ?? 0) >= 2 && has(name($0.elementId), "bearing|girder|beam|cap|abutment|pier|column") }
            if !below.isEmpty {
                links.append(VisitLink(elements: [joint.elementId] + below.map { $0.elementId },
                                       text: "The \(name(joint.elementId).lowercased()) lets water onto the \(below.map { name($0.elementId).lowercased() }.joined(separator: " and ")) below it. Fixing the joint first slows both."))
            }
        }

        let rank = ["NOW": 0, "SOON": 1, "PLAN": 2]
        let cause = links.first?.elements.first
        func own(_ c: VisitCall) -> String {
            let cs = c.cs ?? 0
            let worse = changes.contains { $0.elementId == c.elementId && $0.dir == "WORSE" }
            return cs >= 4 ? "NOW" : cs == 3 || worse ? "SOON" : "PLAN"
        }
        let ranked = calls.filter { ($0.cs ?? 0) >= 2 }.map { c -> (VisitRepair, Int, Bool) in
            let cs = c.cs ?? 0
            let worse = changes.contains { $0.elementId == c.elementId && $0.dir == "WORSE" }
            let isCause = cause == c.elementId
            // The cause of a link is fixed first, as urgently as the worst part it damages.
            var when = own(c)
            if isCause, let l = links.first {
                for id in l.elements { if let o = calls.first(where: { $0.elementId == id }).map(own), rank[o]! < rank[when]! { when = o } }
            }
            let d = c.defect.flatMap { p.defect($0) }.map { $0.name.components(separatedBy: CharacterSet(charactersIn: "(,/"))[0].trimmingCharacters(in: .whitespaces).lowercased() }
            let action = isCause && has(name(c.elementId), "joint") ? "Reseal the \(name(c.elementId).lowercased())"
                : d.map { "Fix the \($0) on the \(name(c.elementId).lowercased())" } ?? "Repair the \(name(c.elementId).lowercased())"
            let why = "\(word(cs)) today\(worse ? ", getting worse" : "")\(isCause ? ", and it is the cause of damage below" : "")."
            return (VisitRepair(elementId: c.elementId, action: action, why: why, when: when), cs, isCause)
        }
        let repairs = ranked.enumerated().sorted { a, b in
            let (x, y) = (a.element, b.element)
            if rank[x.0.when]! != rank[y.0.when]! { return rank[x.0.when]! < rank[y.0.when]! }
            // A Severe part comes before the cause of a link, even at the same urgency.
            if (x.1 >= 4) != (y.1 >= 4) { return x.1 >= 4 }
            if x.2 != y.2 { return x.2 }
            if x.1 != y.1 { return x.1 > y.1 }
            return a.offset < b.offset // stable, like Array.prototype.sort
        }.map { $0.element.0 }

        let worst = calls.compactMap { $0.cs }.max() ?? 0
        let narrative = "\(calls.count) parts rated. Worst: \(worst > 0 ? word(worst) : "none"). \(changes.filter { $0.dir == "WORSE" }.count) getting worse since the last inspection."
        return VisitReport(changes: changes, links: links, issues: issues, repairs: repairs, narrative: narrative)
    }
}
