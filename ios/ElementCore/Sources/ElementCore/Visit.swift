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
    /// Short part word for report text: "deck", "joint", "girder". Same as web/core partWord.
    public func partWord(_ packName: String, _ id: String) -> String? {
        guard let n = spec.packs[packName]?.element(id)?.name else { return nil }
        var w = n.components(separatedBy: ",")[0]
        if w.hasPrefix("Open ") { w.removeFirst(5) }
        return w.components(separatedBy: "/")[0].trimmingCharacters(in: .whitespaces).lowercased()
    }

    /// Part ids the model echoes ("[300]", "element 300") become words: "leakage from element 300 has caused" reads
    /// "leakage from the joint has caused"; an id right after the part's own word is dropped; without a pack the id is dropped.
    /// Same as web/core partIdsToWords.
    public func partIdsToWords(_ t: String, _ packName: String? = nil) -> String {
        var s = t.replacingOccurrences(of: #"^\s*\[\d{1,4}\]\s*"#, with: "", options: .regularExpression)
        let re = try! NSRegularExpression(pattern: #"(\s*)(\b(?:in|at|on|of|for|from|to|by|with)\s+)?(\bthe\s+)?(?:\belements?\s+(\d{1,4})\b|\[(\d{1,4})\])"#, options: [.caseInsensitive])
        let ns = s as NSString
        var out = ""; var pos = 0
        for m in re.matches(in: s, range: NSRange(location: 0, length: ns.length)) {
            out += ns.substring(with: NSRange(location: pos, length: m.range.location - pos))
            let g = { (i: Int) -> String? in m.range(at: i).location == NSNotFound ? nil : ns.substring(with: m.range(at: i)) }
            let id = g(4) ?? g(5) ?? ""
            let w = packName.flatMap { partWord($0, id) }
            let before = ns.substring(with: NSRange(location: max(0, m.range.location - 32), length: m.range.location - max(0, m.range.location - 32))).lowercased()
            if let w, before.range(of: "\\b\(NSRegularExpression.escapedPattern(for: w))s?\\W*(?:\\w+\\W+)?$", options: .regularExpression) == nil {
                out += (g(1) ?? "") + (g(2) ?? "") + "the " + w
            } else { out += " " }
            pos = m.range.location + m.range.length
        }
        out += ns.substring(from: pos)
        s = out.replacingOccurrences(of: #"\s+([.,;:])"#, with: "$1", options: .regularExpression)
            .replacingOccurrences(of: #"\s{2,}"#, with: " ", options: .regularExpression)
        return s.trimmingCharacters(in: .whitespaces)
    }

    /// Today's ratings win. Why a cloud visit report can't be used (empty when it can). Same rules as web/core checkVisit.
    public func checkVisit(_ packName: String, _ report: VisitReport, today: [(String, Int?)], last: [String: Int] = [:]) -> [String] {
        guard let p = spec.packs[packName] else { return [] }
        var errs: [String] = []
        let W = "(Good|Fair|Poor|Severe|CS[1-4])"
        let word = { (k: Int) in p.levels[String(k)] ?? String(k) }
        func lvl(_ w: String) -> Int? {
            if w.uppercased().hasPrefix("CS"), let k = Int(w.dropFirst(2)) { return k }
            return p.levels.first { $0.value.lowercased() == w.lowercased() }.flatMap { Int($0.key) }
        }
        let past = #"(?!\s+(?:in|through|until|by|back in|as of)\s+(?:19|20)\d\d)"#
        let claimNow = [#"\b(?:remain(?:s|ed|ing)?|still|stay(?:s|ed)?|unchanged at|now|currently|is|rated)\s+(?:at\s+|in\s+|as\s+)?(?:a\s+)?(?:still\s+|now\s+)?"# + W + #"\b"# + past,
                        #"\b"# + W + #"\s+(?:condition\s+)?(?:today|now|this\s+(?:visit|inspection|cycle))\b"#]
        func groups(_ pattern: String, _ text: String) -> [String] {
            let re = try! NSRegularExpression(pattern: pattern, options: [.caseInsensitive]); let ns = text as NSString
            return re.matches(in: text, range: NSRange(location: 0, length: ns.length)).map { ns.substring(with: $0.range(at: 1)) }
        }
        let todayCs = Dictionary(today.map { ($0.0, $0.1) }, uniquingKeysWith: { a, _ in a })
        for c in report.changes {
            guard let t = todayCs[c.elementId] ?? nil else { continue }
            for k in claimNow.flatMap({ groups($0, c.text) }).compactMap(lvl) where k != t { errs.append("change \(c.elementId): says \(word(k)), rated \(word(t)) today") }
            if let l = last[c.elementId] {
                if t > l && c.dir != "WORSE" { errs.append("change \(c.elementId): \(c.dir), but \(word(l)) last time and \(word(t)) today") }
                if t < l && c.dir == "WORSE" { errs.append("change \(c.elementId): WORSE, but better than last time") }
            }
        }
        let free = report.links.map(\.text) + report.repairs.map(\.why) + [report.narrative]
        for (id, cs) in today {
            guard let cs, let w = partWord(packName, id) else { continue }
            let pat = #"\b"# + NSRegularExpression.escapedPattern(for: w) + #"s?\b[^.;:]{0,40}?\b(?:remain(?:s|ed|ing)?|still|stay(?:s|ed)?|unchanged at|is now|rated)\s+(?:at\s+|in\s+|as\s+)?(?:a\s+)?"# + W + #"\b"# + past
            for text in free { for k in groups(pat, text).compactMap(lvl) where k != cs { errs.append("\(w): says \(word(k)), rated \(word(cs)) today") } }
        }
        let broken = #"\b(?:from|of|at|on|to|by|with|into|onto|the|an?)\s+(?:has|have|had|is|are|was|were)\b|\b(?:the|an?)\s+(?:the|an?)\b"#
        for text in report.changes.map(\.text) + report.links.map(\.text) + report.repairs.flatMap({ [$0.action, $0.why] }) + [report.narrative] {
            if let r = text.range(of: broken, options: [.regularExpression, .caseInsensitive]) { errs.append("broken phrase: \"\(text[r])\"") }
        }
        for c in report.changes where c.text.trimmingCharacters(in: .whitespaces).isEmpty { errs.append("change \(c.elementId): empty") }
        return errs
    }

    public func parseVisit(_ raw: String, pack packName: String? = nil) -> (ok: Bool, report: VisitReport?, errors: [String]) {
        guard let o = jsonObject(raw) else { return (false, nil, ["no JSON object"]) }
        let base = parseRecord(raw)
        let arr: (String) -> [JSON] = { o[$0]?.arr ?? [] }
        let plain: (String) -> String = { self.partIdsToWords($0, packName) }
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
        return (base.errors.isEmpty, VisitReport(changes: changes, links: links, issues: base.issues, repairs: repairs, narrative: plain(base.narrative)), base.errors)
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
            // A condition comes with how much of the part is in it ("Fair in 2022 (40 sf)"). Same as web/core draftVisit.
            let unit = p.element(c.elementId)?.unit ?? ""
            let amt: (Int, Double?) -> String = { k, q in
                guard k >= 2, let q = q, q > 0 else { return "" }
                return " (\(fmt(q)) \(unit))"
            }
            let path = (past.map { "\(word($0.cs)) in \(String($0.year))\(amt($0.cs, $0.qty))" } + ["\(word(cs)) today\(amt(cs, c.q))"]).joined(separator: ", ")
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
            // A name with alternatives ("Delamination, spall or patched area") gives the one the note uses. Same as web/core defectWord.
            let d = c.defect.flatMap { p.defect($0) }.map { def -> String in
                let alts = def.name.components(separatedBy: "(")[0].replacingOccurrences(of: " or ", with: ",").components(separatedBy: ",")
                    .map { $0.trimmingCharacters(in: .whitespaces).lowercased() }.filter { !$0.isEmpty }
                let n = c.note.lowercased()
                return alts.first { n.contains(String($0.prefix(4))) } ?? alts.first ?? ""
            }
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
