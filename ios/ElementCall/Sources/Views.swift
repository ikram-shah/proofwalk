import ElementCore
import PhotosUI
import SwiftUI

// Screens follow docs/element-call/mocks.html. Big targets: the inspector may be wearing gloves under a deck.

enum Tone { case ok, warn, bad, info, plain
    // Light theme (demo-readable): pale fills, dark text. Matches web/app/src/styles.css.
    var bg: Color { switch self { case .ok: return Color(red: 0.925, green: 0.992, blue: 0.953); case .warn: return Color(red: 1, green: 0.969, blue: 0.902)
        case .bad: return Color(red: 0.992, green: 0.925, blue: 0.925); case .info: return Color(red: 0.933, green: 0.953, blue: 1); case .plain: return Color(white: 0.93) } }
    var fg: Color { switch self { case .ok: return Color(red: 0.078, green: 0.325, blue: 0.176); case .warn: return Color(red: 0.486, green: 0.239, blue: 0.024)
        case .bad: return Color(red: 0.541, green: 0.110, blue: 0.110); case .info: return Color(red: 0.118, green: 0.227, blue: 0.541); case .plain: return .primary } }
}
enum Theme {
    static let accent = Color(red: 0.114, green: 0.306, blue: 0.847)   // #1d4ed8, same as web
    static let fill = Color(white: 0.94)        // secondary buttons, photo picker
    static let panel = Color(white: 0.965)      // note editor, call box
}
struct Pill: View { let text: String; let tone: Tone
    var body: some View { Text(text).font(.caption.bold()).padding(.horizontal, 8).padding(.vertical, 3).background(tone.bg).foregroundStyle(tone.fg).clipShape(Capsule()) } }
struct Banner: View { let text: String; let tone: Tone
    var body: some View { Text(text).font(.callout).frame(maxWidth: .infinity, alignment: .leading).padding(12).background(tone.bg).foregroundStyle(tone.fg).clipShape(RoundedRectangle(cornerRadius: 12)) } }
struct BigButton: View { let title: String; var primary = false; let action: () -> Void
    var body: some View { Button(action: action) { Text(title).font(.headline).frame(maxWidth: .infinity, minHeight: 56) }
        .background(primary ? Theme.accent : Theme.fill).foregroundStyle(primary ? Color.white : Color.primary).clipShape(RoundedRectangle(cornerRadius: 14)) } }

struct NetPills: View { @EnvironmentObject var m: AppModel
    var body: some View { HStack(spacing: 6) {
        m.online ? Pill(text: "Online", tone: .ok) : Pill(text: "Offline", tone: .warn)
        if m.syncing { Pill(text: "Syncing", tone: .info) }
        let q = m.state.pendingUploads.count; if q > 0 { Pill(text: "\(q) queued", tone: .plain) }
    } } }

struct RootView: View {
    @EnvironmentObject var m: AppModel
    var body: some View { NavigationStack { TodayView() } }
}

// MARK: 1. Today
struct TodayView: View {
    @EnvironmentObject var m: AppModel
    @State private var compiling = false
    @State private var showEval = false
    var body: some View {
        List {
            Section {
                NetPills()
                if let note = m.firebase?.availabilityNote { Banner(text: note, tone: .warn) }
                if let at = m.state.cardsCompiledAt {
                    Banner(text: "Cards ready offline: \(m.cardsReady) elements · compiled by \(m.state.cardsCompiledBy ?? "code") · \(at.prefix(16).replacingOccurrences(of: "T", with: " ")) UTC", tone: .ok)
                } else {
                    Banner(text: "Compile tomorrow's cards while you have signal. They are cached for use under the bridge.", tone: .info)
                }
                BigButton(title: compiling ? "Compiling…" : "Compile cards for today's route", primary: m.state.cardsCompiledAt == nil) {
                    compiling = true; Task { await m.compileCards(); compiling = false }
                }.disabled(compiling).listRowSeparator(.hidden)
            }
            Section("Today's route") {
                ForEach(m.state.route) { b in
                    NavigationLink(value: b.id) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text("\(b.id) · \(b.name)").font(.headline)
                            let done = m.state.latestCalls(b.id).count
                            Text("\(done) of \(b.elements.count) elements called · \(b.owner)").font(.subheadline).foregroundStyle(.secondary)
                        }.padding(.vertical, 6)
                    }
                }
            }
            Section {
                NavigationLink("Synced and re-checked", value: "synced")
                Text(m.providerLabel).font(.footnote).foregroundStyle(.secondary).onLongPressGesture { showEval = true }
                Text("District data: \(m.districtSource)").font(.footnote).foregroundStyle(.secondary).accessibilityIdentifier("districtSource")
                if let msg = m.message { Text(msg).font(.footnote).foregroundStyle(Tone.warn.fg) }
            }
        }
        .navigationTitle("ProofWalk")
        .navigationDestination(for: String.self) { v in if v == "synced" { SyncedView() } else { BridgeView(sid: v) } }
        .sheet(isPresented: $showEval) { EvalView() }
    }
}

// MARK: 2. Bridge
struct ElementTarget: Hashable { let sid: String; let eid: String }
struct BridgeView: View {
    @EnvironmentObject var m: AppModel
    let sid: String
    var body: some View {
        let b = m.state.bridge(sid)
        List {
            if let b {
                Section { NetPills(); Text("\(b.owner) owner · \(b.elements.count) elements").foregroundStyle(.secondary) }
                Section("Elements") {
                    ForEach(b.elements, id: \.id) { e in
                        NavigationLink(value: ElementTarget(sid: sid, eid: e.id)) { ElementRow(sid: sid, e: e) }
                    }
                }
                let issues = m.state.recordIssues(m.engine, sid).filter { $0.kind == "RECORD_BLANK" }
                if !issues.isEmpty { Section("Still blank on this bridge (SNBI)") { ForEach(issues, id: \.text) { Text($0.text).font(.callout) } } }
            }
        }
        .navigationTitle(b.map { "\($0.id)" } ?? sid)
        .navigationDestination(for: ElementTarget.self) { t in ElementView(sid: t.sid, eid: t.eid) }
    }
}
struct ElementRow: View {
    @EnvironmentObject var m: AppModel
    let sid: String; let e: ElementRec
    var body: some View {
        let card = m.card(sid, e.id)
        let p = m.spec.packs[card?.pack ?? "bridge"]
        let call = m.state.latestCalls(sid).first { $0.elementId == e.id }
        VStack(alignment: .leading, spacing: 4) {
            Text("\(e.id) · \(card?.element.name ?? "")").font(.headline)
            if let l = card?.last { Text("Last \(String(l.year)): \(p?.levelName(l.cs) ?? "CS\(l.cs)") \(fmt(l.qty)) \(card?.element.unit ?? "")").font(.subheadline).foregroundStyle(.secondary) }
            if let c = call, let cs = c.cs { Pill(text: "Called: \(p?.levelName(cs) ?? "CS\(cs)") \(c.q.map { fmt($0) } ?? "") \(c.unit)", tone: .ok) }
        }.padding(.vertical, 6)
    }
}

// MARK: 3. Element (the main screen)
struct ElementView: View {
    @EnvironmentObject var m: AppModel
    @Environment(\.dismiss) private var dismiss
    let sid: String; let eid: String
    @State private var note = ""
    @State private var run: RunResult?
    @State private var runNote = ""
    @State private var running = false
    @State private var photoItem: PhotosPickerItem?
    @State private var photo: Data?
    @State private var scaleInShot = false
    @State private var editing = false
    @State private var savedId: String?
    @FocusState private var noteFocused: Bool

    var attachments: [String] { (photo != nil ? ["photo"] : []) + (scaleInShot ? ["scale"] : []) }

    var body: some View {
        if let card = m.card(sid, eid) {
            let pack = m.spec.packs[card.pack]!
            let live = m.engine.live(card, note, attachments: attachments)
            // The model answer applies only to the note it read; until then the live code pass shows.
            // Attachments added after the answer are re-applied in code (photo, scale).
            let modelRun = runNote == note ? run : nil
            let r = modelRun.map { m.engine.caller.call(card, note, parseCall($0.rawText).call, attachments: attachments) } ?? live
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    HStack { NetPills(); Spacer(); ModelLabel(run: modelRun, running: running) }
                    VStack(alignment: .leading, spacing: 2) {
                        Text("\(card.element.id) · \(card.element.name)").font(.title3.bold())
                        if let l = card.last { Text("Last \(String(l.year)): \(pack.levelName(l.cs)) \(fmt(l.qty)) \(card.element.unit). \(l.note)").font(.subheadline).foregroundStyle(.secondary) }
                    }
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Your note (type, or tap the mic on the keyboard)").font(.caption).foregroundStyle(.secondary)
                        TextEditor(text: $note).focused($noteFocused).frame(minHeight: 110).padding(8).scrollContentBackground(.hidden).background(Theme.panel).clipShape(RoundedRectangle(cornerRadius: 12))
                        let demos = m.state.bridge(sid)?.demoNotes.filter { $0.elementId == eid } ?? []
                        if !demos.isEmpty && note.isEmpty { ForEach(demos, id: \.note) { d in Button("Demo note: \(d.note)") { note = d.note }.font(.footnote) } }
                    }
                    ChecklistView(pack: pack, result: r)
                    CallBox(pack: pack, card: card, result: r)
                    HStack(spacing: 10) {
                        PhotosPicker(selection: $photoItem, matching: .images) { Label(photo == nil ? "Attach photo" : "Photo attached", systemImage: "camera").frame(maxWidth: .infinity, minHeight: 52) }
                            .background(Theme.fill).clipShape(RoundedRectangle(cornerRadius: 14))
                        Toggle("Scale in shot", isOn: $scaleInShot).toggleStyle(.button).frame(minHeight: 52)
                    }
                    if savedId == nil {
                        HStack(spacing: 10) {
                            BigButton(title: "Accept", primary: true) { savedId = m.accept(sid: sid, card: card, note: note, attachments: attachments, run: modelRun, photo: photo) }
                                .disabled(note.trimmingCharacters(in: .whitespaces).isEmpty)
                            BigButton(title: "Edit") { editing = true }.disabled(r.cs == nil)
                        }
                    } else {
                        Banner(text: m.online ? "Saved. Uploading and queued for the cloud re-check." : "Saved on the phone. It syncs and gets re-checked when you are back in coverage.", tone: .ok)
                        BigButton(title: "Back to bridge", primary: true) { dismiss() }
                    }
                }.padding(16)
            }
            .navigationTitle(sid)
            .navigationBarTitleDisplayMode(.inline)
            .scrollDismissesKeyboard(.interactively)
            .toolbar { ToolbarItemGroup(placement: .keyboard) { Spacer(); Button("Done") { noteFocused = false } } }
            // On a pause (idle_ms) or right away at a sentence end. task(id:) cancels the previous wait as you type.
            .task(id: note) {
                let t = note.trimmingCharacters(in: .whitespaces)
                guard !t.isEmpty else { run = nil; return }
                let sentenceEnd = note.hasSuffix(".") || note.hasSuffix("\n")
                if !sentenceEnd { try? await Task.sleep(nanoseconds: UInt64(m.idleMs) * 1_000_000) }
                if Task.isCancelled { return }
                running = true
                let res = await m.run(card, note: note, attachments: attachments)
                if !Task.isCancelled { run = res; runNote = note }
                running = false
            }
            .onChange(of: photoItem) { _, item in Task { photo = try? await item?.loadTransferable(type: Data.self) } }
            .sheet(isPresented: $editing) { EditSheet(pack: pack, cs: r.cs ?? 2, q: r.q, unit: card.element.unit) { cs, q in
                let id = savedId ?? m.accept(sid: sid, card: card, note: note, attachments: attachments, run: modelRun, photo: photo)
                m.edit(id, cs: cs, q: q); savedId = id
            } }
        } else { Text("No card for this element.") }
    }
}

struct ModelLabel: View {
    let run: RunResult?; let running: Bool
    var body: some View {
        if running { Pill(text: "Calling…", tone: .info) }
        else if let inf = run?.inference {
            // Which model answered comes from the SDK response, never hardcoded.
            let tone: Tone = inf.source == "ON_DEVICE" ? .info : inf.source == "IN_CLOUD" ? .ok : .warn
            Pill(text: "\(label(inf.source)) · \(String(format: "%.1f", Double(inf.latencyMs) / 1000)) s", tone: tone).accessibilityLabel("Answered by \(inf.modelId)")
        } else if run != nil { Pill(text: "Code only", tone: .warn) }
    }
    func label(_ s: String) -> String { ["ON_DEVICE": "On-device", "IN_CLOUD": "Cloud", "MOCK": "MOCK", "FIXTURE": "Fixture"][s] ?? s }
}

struct ChecklistView: View {
    let pack: RulePack; let result: CallResult
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("What this call needs (ticks as you type)").font(.caption).foregroundStyle(.secondary).padding(.bottom, 4)
            if result.checklist.isEmpty { Text(result.cs == 1 ? "Nothing to prove: no defects noted." : "Start the note.").font(.callout).foregroundStyle(.secondary) }
            ForEach(result.checklist, id: \.id) { c in
                VStack(alignment: .leading, spacing: 2) {
                    HStack { Text(c.label); Spacer(); c.present ? Pill(text: "✓", tone: .ok) : Pill(text: "Missing", tone: c.id == result.primary ? .warn : .plain) }
                    if !c.present && c.id == result.primary, let why = pack.evidence.first(where: { $0.id == c.id })?.why { Text(why).font(.footnote).foregroundStyle(Tone.warn.fg) }
                }.padding(.vertical, 8)
                Divider()
            }
        }
    }
}

struct CallBox: View {
    let pack: RulePack; let card: Card; let result: CallResult
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let cs = result.cs {
                Text("\(pack.levelLong(cs))").font(.system(size: 30, weight: .heavy))
                Text([result.defect.map { "\($0) \(result.defectName ?? "")" }, result.q.map { "\(fmt($0)) \(result.unit)" }, result.location].compactMap { $0 }.joined(separator: " · ")).font(.headline)
                if !result.reasons.isEmpty { Text("Decided by: " + result.reasons.joined(separator: "; ")).font(.footnote).foregroundStyle(.secondary) }
                if result.change.status == "UP" { Banner(text: result.change.text + " Take a close-up with a scale before you leave.", tone: .warn) }
                else if result.change.status != "NEW" { Text(result.change.text).font(.footnote).foregroundStyle(.secondary) }
                if result.critical { Banner(text: "Critical finding: notify the engineer before you leave the site.", tone: .bad) }
                if result.raised { Banner(text: "Raised by the numbers or words in your note (the model said \(pack.levelName(result.modelCs ?? 1))).", tone: .info) }
                Text(m(result.confidence.label)).font(.caption.bold()).foregroundStyle(.secondary)
            } else { Text("No call yet").font(.title3).foregroundStyle(.secondary) }
        }.frame(maxWidth: .infinity, alignment: .leading).padding(14).background(Theme.panel).clipShape(RoundedRectangle(cornerRadius: 14))
    }
    func m(_ l: String) -> String { ["READY": "Ready", "CHECK": "Check this", "NEEDS_CALL": "Needs your call"][l] ?? l }
}

struct EditSheet: View {
    @Environment(\.dismiss) private var dismiss
    let pack: RulePack; @State var cs: Int; @State var q: Double?; let unit: String
    let onSave: (Int, Double?) -> Void
    @State private var qText = ""
    var body: some View {
        NavigationStack {
            Form {
                Picker("Condition state", selection: $cs) { ForEach(1...4, id: \.self) { Text(pack.levelLong($0)).tag($0) } }.pickerStyle(.inline)
                TextField("Quantity (\(unit))", text: $qText).keyboardType(.decimalPad)
                Text("Your call is saved as edited. The cloud re-check still reads it, and the program manager sees both.").font(.footnote).foregroundStyle(.secondary)
            }
            .navigationTitle("Edit call")
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Save") { onSave(cs, Double(qText) ?? q); dismiss() } }
                       ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
            .onAppear { qText = q.map { fmt($0) } ?? "" }
        }
    }
}

// MARK: 4. Synced
struct SyncedView: View {
    @EnvironmentObject var m: AppModel
    var body: some View {
        List {
            Section { NetPills(); if !m.online { Banner(text: "No signal. Calls are safe on the phone and sync when you are back in coverage.", tone: .warn) }
                BigButton(title: m.syncing ? "Syncing…" : "Sync now", primary: true) { Task { await m.sync() } }.disabled(!m.online || m.syncing).listRowSeparator(.hidden)
                if let msg = m.message { Text(msg).font(.footnote).foregroundStyle(Tone.warn.fg).accessibilityIdentifier("syncMessage") } }
            ForEach(m.state.route) { b in
                let calls = m.state.latestCalls(b.id)
                if !calls.isEmpty {
                    Section("\(b.id) · \(b.name)") {
                        ForEach(calls) { c in
                            let o = m.outcome(c)
                            VStack(alignment: .leading, spacing: 4) {
                                HStack { Text("\(c.elementId) · \(c.cs.map { "CS\($0)" } ?? "-")\(c.q.map { " \(fmt($0)) \(c.unit)" } ?? "")").font(.headline); Spacer()
                                    Pill(text: o == "AGREE" ? "Agrees" : o == "DISAGREE" ? "Disagrees" : o == "UNSURE" ? "Unsure" : "Waiting", tone: o == "AGREE" ? .ok : o == "PENDING" ? .plain : o == "UNSURE" ? .warn : .bad) }
                                if let r = c.recheck { Text(r.reason).font(.footnote).foregroundStyle(.secondary); Text("Re-check by \(r.source == "MOCK" ? "MOCK" : r.modelId)").font(.caption2).foregroundStyle(.secondary) }
                                Text(c.uploaded ? "Uploaded" : "On the phone, queued").font(.caption2).foregroundStyle(.secondary)
                            }.padding(.vertical, 4)
                        }
                        ForEach(m.state.recordIssues(m.engine, b.id).filter { $0.kind != "NOT_INSPECTED" }, id: \.text) { i in Text(i.text).font(.footnote).foregroundStyle(Tone.warn.fg) }
                    }
                }
            }
        }.navigationTitle("Synced")
    }
}

// MARK: Hidden: on-device eval and speed (long-press the provider line on Today)
struct EvalView: View {
    @EnvironmentObject var m: AppModel
    @State private var rows: [String] = []
    @State private var running = false
    @State private var summary = ""
    var body: some View {
        NavigationStack {
            List {
                Section { Text("Runs the bundled Eval A seed notes through the same prompt with ONLY_ON_DEVICE, and records CS, latency and which model answered. Share the JSON and save it to eval/results/device/.").font(.footnote)
                    BigButton(title: running ? "Running…" : "Run on-device eval", primary: true) { Task { await runEval() } }.disabled(running) }
                if !summary.isEmpty { Section("Summary") { Text(summary) } }
                if !rows.isEmpty { Section { ShareLink(item: "[" + rows.joined(separator: ",\n") + "]") { Label("Share results JSON", systemImage: "square.and.arrow.up") } } }
            }.navigationTitle("On-device eval")
        }
    }
    func runEval() async {
        guard let url = Bundle.main.url(forResource: "eval/seed", withExtension: "jsonl"), let text = try? String(contentsOf: url, encoding: .utf8) else { summary = "No eval/seed.jsonl in the bundle"; return }
        running = true; rows = []
        var exact = 0, n = 0, totalMs = 0
        for line in text.split(separator: "\n") {
            guard let o = try? JSON.parse(String(line)), let id = o["id"]?.str, let note = o["note"]?.str, let pk = o["pack"]?.str, let gold = o["cs"]?.int, let ci = o["card"],
                  let card = try? m.engine.caller.cards.compile(pk, CardInput.from(ci)) else { continue }
            let r = await m.engine.run(card: card, note: note, provider: m.provider, mode: .onlyOnDevice)
            n += 1; totalMs += r.inference?.latencyMs ?? 0; if r.result.cs == gold { exact += 1 }
            let row = JSON.object([("id", .string(id)), ("gold", .number(Double(gold))), ("cs", r.result.cs.map { .number(Double($0)) } ?? .null), ("modelCs", r.result.modelCs.map { .number(Double($0)) } ?? .null),
                                   ("source", .string(r.inference?.source ?? "NONE")), ("model", .string(r.inference?.modelId ?? "")), ("latencyMs", .number(Double(r.inference?.latencyMs ?? 0))),
                                   ("promptTokens", .number(Double(r.prompt.budget.total))), ("raw", .string(r.rawText)), ("status", .string(r.status))])
            rows.append(row.description)
            summary = "\(n) notes · exact CS \(exact)/\(n) · mean latency \(n > 0 ? totalMs / n : 0) ms"
        }
        running = false
    }
}
