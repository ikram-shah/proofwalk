import Foundation

// Offline field state for the iPhone app: today's route, cached cards, local calls and the sync queue.
// Pure Codable value types so the whole element flow works in airplane mode and is testable on Linux.

public struct ElementRec: Codable, Hashable { public let id: String; public let totalQty: Double; public let fractureCritical: Bool }
public struct DemoNote: Codable, Hashable { public let elementId: String; public let note: String }
public struct BridgeRec: Codable, Identifiable, Hashable {
    public let id, name, owner, status, pack: String; public let routeOrder: Int; public var elements: [ElementRec]
    public var record: [String: String]; public let demoNotes: [DemoNote]
}
public struct HistoryRec: Codable, Hashable { public let structureId, elementId: String; public let year, cs: Int; public let qty: Double; public let defect: String?; public let note: String }
public struct OverrideRec: Codable, Hashable { public let id: String; public let elementId: String?; public let text: String }
public struct RecheckRec: Codable, Hashable {
    public let v: String; public let d: String?; public let cs: Int?; public let reason: String; public let used: [String]; public let modelId: String; public let source: String; public let baseRev: Int; public let at: String
    public init(v: String, d: String?, cs: Int?, reason: String, used: [String], modelId: String, source: String, baseRev: Int, at: String) {
        self.v = v; self.d = d; self.cs = cs; self.reason = reason; self.used = used; self.modelId = modelId; self.source = source; self.baseRev = baseRev; self.at = at
    }
}
public struct CallRec: Codable, Identifiable, Hashable {
    public let id, structureId, elementId, pack, note: String
    public var attachments: [String]
    public var defect: String?; public var cs: Int?; public var q: Double?; public let unit: String; public var location: String?
    public var label: String; public var missing: [Int]; public let source, modelId: String; public let latencyMs: Int
    public var edited: Bool; public var rev: Int; public let createdAt: String
    public var uploaded: Bool; public var recheck: RecheckRec?
    public var photoFile: String?
    public init(id: String, structureId: String, elementId: String, pack: String, note: String, attachments: [String], defect: String?, cs: Int?, q: Double?, unit: String,
                location: String?, label: String, missing: [Int], source: String, modelId: String, latencyMs: Int,
                edited: Bool, rev: Int, createdAt: String, uploaded: Bool, recheck: RecheckRec?, photoFile: String?) {
        self.id = id; self.structureId = structureId; self.elementId = elementId; self.pack = pack; self.note = note; self.attachments = attachments
        self.defect = defect; self.cs = cs; self.q = q; self.unit = unit; self.location = location; self.label = label; self.missing = missing
        self.source = source; self.modelId = modelId; self.latencyMs = latencyMs; self.edited = edited; self.rev = rev; self.createdAt = createdAt
        self.uploaded = uploaded; self.recheck = recheck; self.photoFile = photoFile
    }
}

/// One bridge visit: the inspector taps Done with this bridge; one cloud call later writes the visit report (stored as its JSON).
public struct VisitRec: Codable, Hashable {
    public let structureId, doneAt: String
    public var reportJSON: String?; public var reportBy: String?; public var uploaded: Bool
    /// Why the cloud report was not used, in plain words (the cloud disagreed with today's ratings, declined, or answered unreadably).
    public var reportNote: String?
    public init(structureId: String, doneAt: String, reportJSON: String? = nil, reportBy: String? = nil, uploaded: Bool = false, reportNote: String? = nil) {
        self.structureId = structureId; self.doneAt = doneAt; self.reportJSON = reportJSON; self.reportBy = reportBy; self.uploaded = uploaded; self.reportNote = reportNote
    }
}

public struct FieldState: Codable {
    public var orgId = "district-4"
    public var bridges: [BridgeRec] = []
    public var history: [HistoryRec] = []
    public var overrides: [OverrideRec] = []
    public var calls: [CallRec] = []
    public var visits: [VisitRec] = []
    /// Card JSON from the cloud compile, keyed "structureId/elementId". Absent means the code-compiled card is used.
    public var cloudCards: [String: String] = [:]
    public var cardsCompiledAt: String?
    public var cardsCompiledBy: String?
    public init() {}

    /// Build state from the shared seed.json (same file as web and the emulator).
    public static func fromSeed(_ text: String) throws -> FieldState {
        let seed = try JSON.parse(text)
        return fromDocs(orgId: seed["orgId"]?.str ?? "district-4", docs: seed["docs"]?.obj ?? [])
    }

    /// Build state from Firestore-shaped docs (full path → data). Used for seed.json and for the live pull of orgs/{org}.
    public static func fromDocs(orgId: String, docs: [(String, JSON)]) -> FieldState {
        var s = FieldState(); s.orgId = orgId
        for (path, o) in docs {
            let p = path.components(separatedBy: "/")
            if p.count == 4 && p[2] == "bridges" {
                s.bridges.append(BridgeRec(id: p[3], name: o["name"]!.str!, owner: o["owner"]?.str ?? "", status: o["status"]?.str ?? "", pack: o["pack"]?.str ?? "bridge",
                                           routeOrder: o["routeOrder"]?.int ?? 0,
                                           elements: (o["elements"]?.arr ?? []).map { ElementRec(id: $0["id"]!.str!, totalQty: $0["totalQty"]!.num!, fractureCritical: $0["fractureCritical"]?.bool ?? false) },
                                           record: Dictionary((o["record"]?.obj ?? []).map { ($0.0, $0.1.str ?? "") }, uniquingKeysWith: { a, _ in a }),
                                           demoNotes: (o["demoNotes"]?.arr ?? []).map { DemoNote(elementId: $0["elementId"]!.str!, note: $0["note"]!.str!) }))
            }
            if p.count == 6 && p[2] == "bridges" && p[4] == "history" {
                s.history.append(HistoryRec(structureId: p[3], elementId: o["elementId"]!.str!, year: o["year"]!.int!, cs: o["cs"]!.int!, qty: o["qty"]!.num!, defect: o["defect"]?.str, note: o["note"]?.str ?? ""))
            }
            if p.count == 4 && p[2] == "overrides" { s.overrides.append(OverrideRec(id: p[3], elementId: o["elementId"]?.str, text: o["text"]!.str!)) }
        }
        s.bridges.sort { $0.routeOrder < $1.routeOrder }
        return s
    }

    /// Replace district data (bridges, history, overrides) with a fresher copy, keeping this phone's calls and cached cards.
    /// An empty pull (no access, empty org) changes nothing.
    public mutating func mergeDistrict(_ fresh: FieldState) {
        guard !fresh.route.isEmpty else { return }
        bridges = fresh.bridges; history = fresh.history; overrides = fresh.overrides; orgId = fresh.orgId
    }

    /// The phone's part inventory (Resources/inventory.json): the full list of rated parts on each route bridge, with their
    /// past inspections. The shared district seed carries 3-4 parts per bridge to keep the web table short; a real element
    /// inspection rates 6-9. Laid over the seed and over every live pull: it adds parts the district lacks (with their history)
    /// and orders them top-down, and never removes or changes a part or a history row the district already has.
    public mutating func applyInventory(_ text: String) throws {
        let j = try JSON.parse(text)
        for (sid, spec) in j["bridges"]?.obj ?? [] {
            guard let i = bridges.firstIndex(where: { $0.id == sid }) else { continue }
            for e in spec["parts"]?.arr ?? [] {
                guard let eid = e["id"]?.str, let total = e["totalQty"]?.num else { continue }
                if !bridges[i].elements.contains(where: { $0.id == eid }) {
                    bridges[i].elements.append(ElementRec(id: eid, totalQty: total, fractureCritical: e["fractureCritical"]?.bool ?? false))
                }
                if !history.contains(where: { $0.structureId == sid && $0.elementId == eid }) {
                    for c in e["past"]?.arr ?? [] {
                        guard let row = c.arr, row.count == 5, let y = row[0].int, let cs = row[1].int, let q = row[2].num, let note = row[4].str else { continue }
                        history.append(HistoryRec(structureId: sid, elementId: eid, year: y, cs: cs, qty: q, defect: row[3].str, note: note))
                    }
                }
            }
            let order = spec["order"]?.strings ?? []
            if !order.isEmpty {
                let rank = { (id: String) in order.firstIndex(of: id) ?? Int.max }
                bridges[i].elements = bridges[i].elements.enumerated().sorted { a, b in
                    rank(a.element.id) != rank(b.element.id) ? rank(a.element.id) < rank(b.element.id) : a.offset < b.offset }.map(\.element)
            }
        }
    }

    public var route: [BridgeRec] { bridges.filter { $0.status == "today" } }
    public func bridge(_ id: String) -> BridgeRec? { bridges.first { $0.id == id } }
    public func last(_ sid: String, _ eid: String) -> LastCycle? {
        history.filter { $0.structureId == sid && $0.elementId == eid }.max { $0.year < $1.year }.map { LastCycle(year: $0.year, cs: $0.cs, qty: $0.qty, defect: $0.defect, note: $0.note) }
    }
    public func cardInput(_ sid: String, _ eid: String) -> CardInput? {
        guard let b = bridge(sid), let e = b.elements.first(where: { $0.id == eid }) else { return nil }
        return CardInput(structureId: b.id, bridgeName: b.name, elementId: e.id, totalQty: e.totalQty, fractureCritical: e.fractureCritical, last: last(sid, eid),
                         overrides: overrides.filter { $0.elementId == nil || $0.elementId == eid }.map { $0.text })
    }
    /// Latest call per element on a bridge (a re-call of the same element replaces the earlier one in the record).
    public func latestCalls(_ sid: String) -> [CallRec] {
        var byEl: [String: CallRec] = [:]
        for c in calls where c.structureId == sid { if let x = byEl[c.elementId], x.createdAt > c.createdAt { continue }; byEl[c.elementId] = c }
        return bridge(sid)?.elements.compactMap { byEl[$0.id] } ?? []
    }
    public var pendingUploads: [CallRec] { calls.filter { !$0.uploaded } }
    public var awaitingRecheck: [CallRec] { calls.filter { $0.recheck == nil } }

    public mutating func add(_ c: CallRec) { calls.append(c) }
    /// The latest visit to a bridge on this phone, if the inspector has finished it.
    public func visit(_ sid: String) -> VisitRec? { visits.last { $0.structureId == sid } }
    /// Finished visits whose report has not come back yet (no signal, or the call failed).
    public var waitingVisits: [VisitRec] { visits.filter { $0.reportJSON == nil } }
    public mutating func finish(_ sid: String, at: String) { if visit(sid) == nil { visits.append(VisitRec(structureId: sid, doneAt: at)) } }
    public mutating func updateVisit(_ sid: String, _ fn: (inout VisitRec) -> Void) { if let i = visits.lastIndex(where: { $0.structureId == sid }) { fn(&visits[i]) } }
    public mutating func update(_ id: String, _ fn: (inout CallRec) -> Void) { if let i = calls.firstIndex(where: { $0.id == id }) { fn(&calls[i]) } }

    /// The person changes the call. Logged as edited; rev steps by one so an older re-check reads as stale.
    public mutating func edit(_ id: String, cs: Int, q: Double?) { update(id) { $0.cs = cs; $0.q = q; $0.edited = true; $0.rev += 1; $0.recheck = nil; $0.uploaded = false } }

    /// Deterministic record check for one bridge from the latest calls.
    public func recordIssues(_ engine: Engine, _ sid: String) -> [RecordIssue] {
        guard let b = bridge(sid), let p = engine.spec.packs[b.pack] else { return [] }
        let calls = latestCalls(sid).map { c in RecordCall(elementId: c.elementId, cs: c.cs, q: c.q, changeExplained: !c.missing.contains { p.changeEvidence.contains($0) }) }
        let els = b.elements.map { e in RecordElement(id: e.id, totalQty: e.totalQty, unit: p.element(e.id)?.unit ?? "", lastCs: last(sid, e.id)?.cs) }
        return engine.records.check(b.pack, elements: els, calls: calls, record: b.record.mapValues { Optional($0) })
    }

    public func fieldCall(_ c: CallRec) -> FieldCall {
        FieldCall(pack: c.pack, elementId: c.elementId, defect: c.defect, cs: c.cs, q: c.q, unit: c.unit, location: c.location, photo: c.attachments.contains("photo"), source: c.source)
    }
}

extension Card {
    /// Read a card back from its JSON (cloud compile result or the cache). Nil if the shape is wrong.
    public static func from(_ j: JSON) -> Card? {
        guard let pack = j["pack"]?.str, let sid = j["structureId"]?.str, let el = j["element"], let eid = el["id"]?.str, let name = el["name"]?.str, let unit = el["unit"]?.str,
              let total = el["totalQty"]?.num, let ds = j["defects"]?.arr, let ev = j["evidence"]?.arr else { return nil }
        let defects = ds.compactMap { d -> CardDefect? in
            guard let id = d["id"]?.str, let n = d["name"]?.str else { return nil }
            return CardDefect(id: id, name: n, cells: Dictionary((d["cells"]?.obj ?? []).compactMap { k, v in v.str.map { (k, $0) } }, uniquingKeysWith: { a, _ in a }),
                              bands: d["bands"]?.str ?? "", needs: Dictionary((d["needs"]?.obj ?? []).map { k, v in (k, (v.arr ?? []).compactMap { $0.int }) }, uniquingKeysWith: { a, _ in a }))
        }
        return Card(pack: pack, structureId: sid, bridgeName: j["bridgeName"]?.str ?? "", element: CardElement(id: eid, name: name, unit: unit, totalQty: total, fractureCritical: el["fractureCritical"]?.bool ?? false),
                    last: LastCycle.from(j["last"]), defects: defects, evidence: ev.compactMap { e in e["id"]?.int.flatMap { id in e["label"]?.str.map { (id, $0) } } }, overrides: j["overrides"]?.strings ?? [])
    }
}
