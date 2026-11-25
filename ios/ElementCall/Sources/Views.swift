import ElementCore
import PhotosUI
import SwiftUI
import UIKit

// iOS 26 navigation (approved round 4 design):
//   Tab bar with two tabs: Route (home) and Outbox. Bridge is pushed inside Route.
//   Each element call is a sheet that zooms from its row, so it covers the tab bar and puts Accept in thumb reach.
//   No stacked modals: Why expands in place, Override is a menu. A More menu replaces the hidden long-press.
//   Large titles on the two tab roots only; the Outbox badge counts only things the inspector must fix.

enum RootTab: Hashable { case route, outbox }

struct RootView: View {
    @EnvironmentObject var m: AppModel
    @State private var tab: RootTab = .route
    var body: some View {
        TabView(selection: $tab) {
            Tab("Route", systemImage: "map", value: RootTab.route) {
                NavigationStack { RouteView() }
            }
            Tab("Outbox", systemImage: "tray", value: RootTab.outbox) {
                NavigationStack { OutboxView() }
            }
            .badge(m.fixItems.count)
        }
        .tabBarMinimizeBehavior(.onScrollDown)
        .tint(DS.ink)
    }
}

/// One thing the inspector should fix before the record is clean: a cloud disagreement or a record conflict.
struct FixItem: Identifiable, Hashable { let id: String; let sid: String; let title: String; let detail: String }

extension AppModel {
    /// Disagreements, unsure re-checks and record conflicts on today's route. SNBI blanks and uncalled elements are not fixes.
    var fixItems: [FixItem] {
        var out: [FixItem] = []
        for b in state.route {
            for c in state.latestCalls(b.id) {
                let o = outcome(c)
                if o == "DISAGREE" || o == "UNSURE" {
                    out.append(FixItem(id: "call-\(c.id)", sid: b.id, title: "\(c.elementId): the cloud \(o == "DISAGREE" ? "disagrees" : "is unsure")", detail: c.recheck?.reason ?? ""))
                }
            }
            for i in state.recordIssues(engine, b.id) where i.kind != "NOT_INSPECTED" && i.kind != "RECORD_BLANK" {
                out.append(FixItem(id: "issue-\(b.id)-\(i.text)", sid: b.id, title: i.text, detail: ""))
            }
        }
        return out
    }
    var elementTotal: Int { state.route.reduce(0) { $0 + $1.elements.count } }
}

/// "6:58 AM" from a stored ISO timestamp.
func clockTime(_ iso: String?) -> String? {
    guard let iso, let d = isoFmt.date(from: iso) else { return nil }
    return d.formatted(date: .omitted, time: .shortened)
}

// MARK: Route (home tab)
struct RouteView: View {
    @EnvironmentObject var m: AppModel
    @State private var compiling = false
    @State private var showEval = false
    @State private var confirmReset = false
    var body: some View {
        List {
            if m.state.cardsCompiledAt == nil {
                Section {
                    VStack(alignment: .leading, spacing: 12) {
                        Text("Get tonight's cards while you have signal. They stay on the phone for use under the bridge.")
                            .font(.subheadline).foregroundStyle(.secondary)
                        Button {
                            compiling = true
                            Task { await m.compileCards(); compiling = false }
                        } label: {
                            Text(compiling ? "Getting cards…" : "Get cards for today").frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.glassProminent).tint(DS.ink).controlSize(.large)
                        .disabled(compiling)
                        .accessibilityIdentifier("compileCards")
                        Text("\(m.state.route.count) bridges · \(m.elementTotal) elements · needs signal once")
                            .font(.footnote).foregroundStyle(.secondary).frame(maxWidth: .infinity)
                    }
                    .padding(.vertical, 6)
                }
            }
            Section {
                ForEach(m.state.route) { b in
                    NavigationLink(value: b.id) { BridgeRow(b: b) }
                        .accessibilityIdentifier("bridge-\(b.id)")
                }
            } footer: {
                VStack(alignment: .leading, spacing: 4) {
                    if let at = clockTime(m.state.cardsCompiledAt) {
                        Text("\(m.elementTotal) cards on this phone · updated \(at)").accessibilityIdentifier("cardsReady")
                    }
                    if let note = m.firebase?.availabilityNote { Text(note).foregroundStyle(DS.needText) }
                    if let msg = m.message { Text(msg).foregroundStyle(DS.needText) }
                }
            }
        }
        .navigationTitle("Route")
        .navigationBarTitleDisplayMode(.large)
        .navigationDestination(for: String.self) { sid in BridgeView(sid: sid) }
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                if !m.online {
                    Image(systemName: "airplane").foregroundStyle(.secondary).accessibilityLabel("No signal")
                }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Section(m.providerLabel) {
                        Button { Task { await m.compileCards() } } label: { Label("Refresh cards", systemImage: "arrow.clockwise") }
                            .disabled(!m.online)
                        Button { showEval = true } label: { Label("On-device eval", systemImage: "gauge.with.dots.needle.33percent") }
                    }
                    Section("District data: \(m.districtSource)") {
                        Button(role: .destructive) { confirmReset = true } label: { Label("Reset demo", systemImage: "arrow.counterclockwise") }
                    }
                } label: {
                    Label("More", systemImage: "ellipsis")
                }
                .accessibilityIdentifier("more")
            }
        }
        .confirmationDialog("Reset the demo?", isPresented: $confirmReset, titleVisibility: .visible) {
            Button("Reset demo", role: .destructive) { m.resetDemo() }
        } message: {
            Text("This removes the calls made on this phone and starts the route from the seed.")
        }
        .sheet(isPresented: $showEval) { EvalView() }
    }
}

struct BridgeRow: View {
    @EnvironmentObject var m: AppModel
    let b: BridgeRec
    var body: some View {
        let done = m.state.latestCalls(b.id).count
        HStack(spacing: 14) {
            ProgressRing(done: done, total: b.elements.count)
            VStack(alignment: .leading, spacing: 2) {
                Text(b.id).font(.body.monospaced())
                Text(b.name).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
            }
            Spacer(minLength: 8)
            Text("\(done)/\(b.elements.count)").font(.subheadline).monospacedDigit().foregroundStyle(.secondary)
        }
        .padding(.vertical, 4)
    }
}

// MARK: Bridge (pushed inside Route)
struct ElementTarget: Identifiable, Hashable { let sid: String; let eid: String; var id: String { "\(sid)/\(eid)" } }

struct BridgeView: View {
    @EnvironmentObject var m: AppModel
    let sid: String
    @State private var target: ElementTarget?
    @Namespace private var zoom
    var body: some View {
        let b = m.state.bridge(sid)
        List {
            if let b {
                Section {
                    ForEach(b.elements, id: \.id) { e in
                        Button { target = ElementTarget(sid: sid, eid: e.id) } label: { ElementRow(sid: sid, e: e) }
                            .tint(Color.primary)
                            .matchedTransitionSource(id: "\(sid)/\(e.id)", in: zoom)
                            .accessibilityIdentifier("element-\(e.id)")
                    }
                } footer: {
                    Text("\(b.owner) owner · \(b.elements.count) elements")
                }
                let blanks = m.state.recordIssues(m.engine, sid).filter { $0.kind == "RECORD_BLANK" }
                if !blanks.isEmpty {
                    Section("Still blank on this bridge (SNBI)") { ForEach(blanks, id: \.text) { Text($0.text).font(.subheadline) } }
                }
            }
        }
        .navigationTitle(sid)
        .navigationSubtitle(b?.name ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .sheet(item: $target) { t in
            ElementSheet(sid: t.sid, eid: t.eid)
                .navigationTransition(.zoom(sourceID: t.id, in: zoom))
        }
    }
}

struct ElementRow: View {
    @EnvironmentObject var m: AppModel
    let sid: String
    let e: ElementRec
    var body: some View {
        let card = m.card(sid, e.id)
        let p = m.spec.packs[card?.pack ?? "bridge"]
        let call = m.state.latestCalls(sid).first { $0.elementId == e.id }
        HStack(spacing: 12) {
            CSGlyph(cs: call?.cs)
            Text(e.id).font(.subheadline.monospaced()).foregroundStyle(.secondary).frame(minWidth: 34, alignment: .leading)
            VStack(alignment: .leading, spacing: 2) {
                Text(card?.element.name.components(separatedBy: ",").first ?? e.id).font(.body)
                if let c = call, let cs = c.cs {
                    Text("\(p?.levelLong(cs) ?? "CS\(cs)")\(c.q.map { " · \(fmt($0)) \(c.unit)" } ?? "")").font(.subheadline).foregroundStyle(.secondary)
                } else if let l = card?.last {
                    Text("Last \(String(l.year)): \(p?.levelName(l.cs) ?? "CS\(l.cs)")").font(.subheadline).foregroundStyle(.secondary)
                } else {
                    Text("No prior call").font(.subheadline).foregroundStyle(.secondary)
                }
            }
            Spacer(minLength: 8)
            if call != nil { Image(systemName: "checkmark").font(.subheadline.weight(.semibold)).foregroundStyle(DS.c1).accessibilityLabel("Called") }
            Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
        }
        .padding(.vertical, 4)
        .contentShape(Rectangle())
    }
}

// MARK: Element call (sheet)
struct ElementSheet: View {
    @EnvironmentObject var m: AppModel
    @Environment(\.dismiss) private var dismiss
    let sid: String
    let eid: String
    @State private var note = ""
    @State private var run: RunResult?
    @State private var runNote = ""
    @State private var running = false
    @State private var photoItem: PhotosPickerItem?
    @State private var photo: Data?
    @State private var scaleInShot = false
    @State private var savedId: String?
    @State private var showWhy = false
    @State private var confirmDiscard = false
    @FocusState private var noteFocused: Bool

    var attachments: [String] { (photo != nil ? ["photo"] : []) + (scaleInShot ? ["scale"] : []) }
    var unsaved: Bool { savedId == nil && !note.trimmingCharacters(in: .whitespaces).isEmpty }

    var body: some View {
        NavigationStack {
            if let card = m.card(sid, eid), let pack = m.spec.packs[card.pack] {
                let live = m.engine.live(card, note, attachments: attachments)
                // The model answer applies only to the note it read; until then the live code pass shows.
                // Attachments added after the answer are re-applied in code (photo, scale).
                let modelRun = runNote == note ? run : nil
                let r = modelRun.map { m.engine.caller.call(card, note, parseCall($0.rawText).call, attachments: attachments) } ?? live
                ScrollView {
                    VStack(alignment: .leading, spacing: 18) {
                        context(card, pack)
                        noteField(card)
                        evidence(pack, r)
                        CallCard(pack: pack, result: r, run: modelRun, running: running, showWhy: $showWhy)
                        if savedId != nil {
                            Notice(text: m.online ? "Saved. Uploading and queued for the cloud re-check." : "Saved on the phone. It syncs and gets re-checked when you are back in coverage.",
                                   systemImage: "checkmark.circle.fill", tone: .ok)
                        }
                    }
                    .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 24)
                }
                .scrollDismissesKeyboard(.interactively)
                .safeAreaInset(edge: .bottom) {
                    // The keyboard covers the toolbar while typing; Accept comes back with Done.
                    if !noteFocused { bottomBar(card, pack, r, modelRun) }
                }
                .navigationTitle("\(card.element.id) \(card.element.name.components(separatedBy: ",").first ?? "")")
                .navigationSubtitle("\(sid) · \(card.bridgeName)")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button { if unsaved { confirmDiscard = true } else { dismiss() } } label: { Image(systemName: "xmark") }
                            .accessibilityLabel("Close")
                    }
                    ToolbarItemGroup(placement: .keyboard) {
                        Spacer()
                        Button("Done") { noteFocused = false }.fontWeight(.semibold)
                    }
                }
                .confirmationDialog("Discard this note?", isPresented: $confirmDiscard, titleVisibility: .visible) {
                    Button("Discard note", role: .destructive) { dismiss() }
                } message: {
                    Text("The call has not been saved.")
                }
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
            } else {
                ContentUnavailableView("No card for this element", systemImage: "doc.questionmark")
            }
        }
        .interactiveDismissDisabled(unsaved)
        .presentationDragIndicator(.visible)
    }

    @ViewBuilder func context(_ card: Card, _ pack: RulePack) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            if let l = card.last {
                Text("Last \(String(l.year)): \(pack.levelName(l.cs)) \(fmt(l.qty)) \(card.element.unit). \(l.note)")
            } else {
                Text("No call on record from last cycle.")
            }
            ForEach(card.overrides, id: \.self) { o in Text("Rule: \(o)") }
        }
        .font(.subheadline).foregroundStyle(.secondary)
    }

    @ViewBuilder func noteField(_ card: Card) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            ZStack(alignment: .topLeading) {
                if note.isEmpty {
                    Text("Write it the way you would on paper, or tap the mic on the keyboard")
                        .foregroundStyle(.tertiary).padding(.horizontal, 14).padding(.vertical, 12).allowsHitTesting(false)
                }
                TextEditor(text: $note)
                    .focused($noteFocused)
                    .scrollContentBackground(.hidden)
                    .padding(.horizontal, 9).padding(.vertical, 4)
                    .frame(minHeight: 104)
                    .accessibilityLabel("Field note")
            }
            .background(DS.fill, in: RoundedRectangle(cornerRadius: 14))
            let demos = m.state.bridge(sid)?.demoNotes.filter { $0.elementId == eid } ?? []
            if !demos.isEmpty && note.isEmpty {
                ForEach(demos, id: \.note) { d in
                    Button("Use demo note: “\(d.note)”") { note = d.note }.font(.footnote).tint(DS.ai)
                        .lineLimit(1).truncationMode(.middle)
                }
            }
        }
    }

    @ViewBuilder func evidence(_ pack: RulePack, _ r: CallResult) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Evidence")
                Spacer()
                if !r.checklist.isEmpty { Text("\(r.checklist.filter { $0.present }.count) of \(r.checklist.count)").monospacedDigit() }
            }
            .font(.footnote).foregroundStyle(.secondary)
            if r.checklist.isEmpty {
                Text(r.cs == 1 ? "Nothing to prove: no defects noted." : "The evidence this call needs appears as you type.")
                    .font(.subheadline).foregroundStyle(.secondary)
            } else {
                FlowLayout(spacing: 6) {
                    ForEach(r.checklist, id: \.id) { c in
                        EvidenceChip(label: c.label, present: c.present, needed: !c.present && c.id == r.primary)
                    }
                }
            }
            if let p = r.primary, let item = r.checklist.first(where: { $0.id == p && !$0.present }),
               let why = pack.evidence.first(where: { $0.id == item.id })?.why {
                Label(why, systemImage: "exclamationmark.triangle").font(.footnote).foregroundStyle(DS.needText)
            }
            Toggle(isOn: $scaleInShot) { Label("Scale in shot", systemImage: "ruler") }
                .toggleStyle(.button).buttonStyle(.bordered).controlSize(.small).tint(scaleInShot ? DS.c1 : .secondary)
        }
    }

    @ViewBuilder func bottomBar(_ card: Card, _ pack: RulePack, _ r: CallResult, _ modelRun: RunResult?) -> some View {
        HStack(spacing: 10) {
            if savedId == nil {
                PhotosPicker(selection: $photoItem, matching: .images) {
                    Image(systemName: photo == nil ? "camera" : "camera.fill").frame(width: 24, height: 24)
                }
                .buttonStyle(.glass).controlSize(.large)
                .accessibilityLabel(photo == nil ? "Attach photo" : "Photo attached")
                Menu {
                    ForEach(1...4, id: \.self) { k in
                        Button(pack.levelLong(k)) { override(card, k, r, modelRun) }
                    }
                } label: {
                    Text("Override")
                }
                .buttonStyle(.glass).controlSize(.large)
                .disabled(r.cs == nil || note.trimmingCharacters(in: .whitespaces).isEmpty)
                Spacer(minLength: 0)
                Button {
                    savedId = m.accept(sid: sid, card: card, note: note, attachments: attachments, run: modelRun, photo: photo)
                } label: {
                    Text("Accept").fontWeight(.semibold).padding(.horizontal, 10)
                }
                .buttonStyle(.glassProminent).tint(DS.ink).controlSize(.large)
                .disabled(note.trimmingCharacters(in: .whitespaces).isEmpty)
            } else {
                Spacer(minLength: 0)
                Button { dismiss() } label: { Text("Done").fontWeight(.semibold).padding(.horizontal, 10) }
                    .buttonStyle(.glassProminent).tint(DS.ink).controlSize(.large)
                    .accessibilityIdentifier("savedDone")
            }
        }
        .padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 4)
    }

    func override(_ card: Card, _ cs: Int, _ r: CallResult, _ modelRun: RunResult?) {
        let id = savedId ?? m.accept(sid: sid, card: card, note: note, attachments: attachments, run: modelRun, photo: photo)
        m.edit(id, cs: cs, q: r.q)
        savedId = id
    }
}

struct CallCard: View {
    let pack: RulePack
    let result: CallResult
    let run: RunResult?
    let running: Bool
    @Binding var showWhy: Bool
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let cs = result.cs {
                HStack(spacing: 10) {
                    CSGlyph(cs: cs, large: true)
                    Text(pack.levelLong(cs)).font(.title3.weight(.semibold))
                    Spacer(minLength: 8)
                    if result.change.status == "UP", let from = result.change.fromCs {
                        Label("was \(pack.levelName(from))", systemImage: "arrow.up.right").font(.footnote).foregroundStyle(DS.needText)
                    }
                }
                let facts = [result.defect.map { "\($0) \(result.defectName ?? "")" }, result.q.map { "\(fmt($0)) \(result.unit)" }, result.location].compactMap { $0 }
                if !facts.isEmpty { Text(facts.joined(separator: " · ")).font(.subheadline) }
                if result.change.status == "UP" { Notice(text: result.change.text + " Take a close-up with a scale before you leave.", systemImage: "camera", tone: .warn) }
                if result.critical { Notice(text: "Critical finding: notify the engineer before you leave the site.", systemImage: "exclamationmark.octagon.fill", tone: .bad) }
                if result.raised {
                    Text("Raised by the numbers or words in your note (the model said \(pack.levelName(result.modelCs ?? 1))).").font(.footnote).foregroundStyle(DS.ai)
                }
                HStack {
                    ModelLabel(run: run, running: running)
                    Spacer()
                    Button { withAnimation(.snappy) { showWhy.toggle() } } label: {
                        HStack(spacing: 3) { Text("Why"); Image(systemName: showWhy ? "chevron.up" : "chevron.down") }
                    }
                    .font(.footnote).foregroundStyle(.secondary)
                }
                if showWhy {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(confidence(result.confidence.label)).fontWeight(.medium)
                        if !result.reasons.isEmpty { Text("Decided by: " + result.reasons.joined(separator: "; ")) }
                        if result.change.status == "SAME" { Text(result.change.text) }
                        Text("The model can raise a call, never lower it below what the numbers and words say.")
                    }
                    .font(.footnote).foregroundStyle(.secondary)
                    .transition(.opacity)
                }
            } else {
                HStack {
                    Text("No call yet").font(.body).foregroundStyle(.secondary)
                    Spacer()
                    ModelLabel(run: run, running: running)
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.systemBackground), in: RoundedRectangle(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(result.critical ? DS.c4 : DS.hairline, lineWidth: result.critical ? 1.5 : 0.5))
        .shadow(color: .black.opacity(0.04), radius: 2, y: 1)
    }
    func confidence(_ l: String) -> String { ["READY": "Ready", "CHECK": "Check this", "NEEDS_CALL": "Needs your call"][l] ?? l }
}

struct ModelLabel: View {
    let run: RunResult?
    let running: Bool
    var body: some View {
        if running {
            AIBadge(text: "Calling…", systemImage: "ellipsis")
        } else if let inf = run?.inference {
            // Which model answered comes from the SDK response, never hardcoded.
            AIBadge(text: "\(label(inf.source)) · \(String(format: "%.1f", Double(inf.latencyMs) / 1000)) s", systemImage: inf.source == "IN_CLOUD" ? "cloud" : "iphone")
                .accessibilityLabel("Answered by \(inf.modelId)")
        } else if run != nil {
            TagView(text: "Code only", tone: .warn)
        }
    }
    func label(_ s: String) -> String { ["ON_DEVICE": "On-device", "IN_CLOUD": "Cloud", "MOCK": "MOCK", "FIXTURE": "Fixture"][s] ?? s }
}

// MARK: Outbox (second tab)
struct OutboxView: View {
    @EnvironmentObject var m: AppModel
    var body: some View {
        let fixes = m.fixItems
        let bridgesWithCalls = m.state.route.filter { !m.state.latestCalls($0.id).isEmpty }
        List {
            Section {
                status
                if let msg = m.message { Text(msg).font(.footnote).foregroundStyle(DS.needText).accessibilityIdentifier("syncMessage") }
            }
            if !fixes.isEmpty {
                Section("Needs a fix") {
                    ForEach(fixes) { f in
                        HStack(alignment: .top, spacing: 12) {
                            Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(DS.need)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(f.title).font(.subheadline)
                                Text(f.detail.isEmpty ? f.sid : "\(f.sid) · \(f.detail)").font(.footnote).foregroundStyle(.secondary)
                            }
                        }
                        .padding(.vertical, 2)
                    }
                }
            }
            ForEach(bridgesWithCalls) { b in
                Section {
                    ForEach(m.state.latestCalls(b.id)) { c in OutboxRow(c: c) }
                } header: {
                    Text("\(b.id) · \(b.name)")
                }
            }
            if bridgesWithCalls.isEmpty {
                ContentUnavailableView("No calls yet", systemImage: "tray", description: Text("Calls you accept on the route land here and sync when you have signal."))
                    .listRowBackground(Color.clear)
            }
        }
        .navigationTitle("Outbox")
        .navigationBarTitleDisplayMode(.large)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { Task { await m.sync() } } label: { Label("Sync now", systemImage: "arrow.triangle.2.circlepath") }
                    .disabled(!m.online || m.syncing)
            }
        }
        .refreshable { await m.sync() }
    }

    @ViewBuilder var status: some View {
        let queued = m.state.pendingUploads.count
        if !m.online {
            Label(queued > 0 ? "No signal. \(queued) on the phone, they sync when you are back in coverage." : "No signal. Calls are safe on the phone.", systemImage: "airplane")
                .font(.subheadline).foregroundStyle(.secondary)
        } else if m.syncing {
            HStack(spacing: 8) { ProgressView(); Text("Syncing…") }.font(.subheadline).foregroundStyle(.secondary)
        } else {
            let model = m.state.calls.compactMap { $0.recheck }.sorted { $0.at < $1.at }.last.map { $0.source == "MOCK" ? "MOCK" : $0.modelId }
            HStack(spacing: 8) {
                Image(systemName: "checkmark.circle.fill").foregroundStyle(DS.c1)
                Text(m.lastSync.map { "Synced \($0.formatted(date: .omitted, time: .shortened))" } ?? (queued > 0 ? "\(queued) waiting to sync" : "Up to date"))
                Spacer(minLength: 8)
                if let model { AIBadge(text: model, systemImage: "cloud") }
            }
            .font(.subheadline)
        }
    }
}

struct OutboxRow: View {
    @EnvironmentObject var m: AppModel
    let c: CallRec
    var body: some View {
        let o = m.outcome(c)
        let p = m.spec.packs[c.pack]
        let name = p?.element(c.elementId)?.name.components(separatedBy: ",").first ?? ""
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 10) {
                CSGlyph(cs: c.cs)
                Text("\(c.elementId) \(name)").font(.body)
                Spacer(minLength: 8)
                TagView(text: o == "AGREE" ? "Agrees" : o == "DISAGREE" ? "Disagrees" : o == "UNSURE" ? "Unsure" : "Waiting",
                        tone: o == "AGREE" ? .ok : o == "PENDING" ? .plain : o == "UNSURE" ? .warn : .bad)
            }
            Text("\(c.cs.flatMap { p?.levelLong($0) } ?? "-")\(c.q.map { " · \(fmt($0)) \(c.unit)" } ?? "")\(c.edited ? " · edited" : "")")
                .font(.subheadline).foregroundStyle(.secondary)
            if let r = c.recheck {
                Text(r.reason).font(.footnote).foregroundStyle(.secondary)
            }
            Text(c.uploaded ? "Uploaded" : "On the phone, queued").font(.caption).foregroundStyle(.tertiary)
        }
        .padding(.vertical, 2)
    }
}

// MARK: On-device eval and speed (More menu on Route)
/// Runs a bundled eval set through the same prompt with ONLY_ON_DEVICE (Apple's on-device model, no cloud), one call at a time.
/// v2: eval/v2-device.jsonl (scripts/spec-sync.sh copies it from eval/notes), 660 calls, test split first. Gold labels stay on the Mac:
/// the shared file holds only the phone's answers, and `npm run device -w eval/runner -- ingest --file <json>` scores it.
struct EvalView: View {
    enum EvalSet: String, CaseIterable, Identifiable { case v2 = "v2 set (660 calls)", seed = "Seed notes (61)"; var id: String { rawValue } }
    @EnvironmentObject var m: AppModel
    @Environment(\.dismiss) private var dismiss
    @State private var evalSet: EvalSet = .v2
    @State private var rows: [String] = []
    @State private var running = false
    @State private var stop = false
    @State private var summary = ""
    @State private var fileURL: URL?
    var body: some View {
        NavigationStack {
            List {
                Section {
                    Text("Runs the bundled notes through the same prompt with ONLY_ON_DEVICE and records the answer, latency and prompt size per call. Keep the app open with the phone plugged in; the screen stays on while it runs. Then share the JSON to the Mac.").font(.footnote)
                    Picker("Set", selection: $evalSet) { ForEach(EvalSet.allCases) { Text($0.rawValue).tag($0) } }.disabled(running)
                    Button { Task { await runEval() } } label: { Text(running ? "Running…" : "Run on-device eval").frame(maxWidth: .infinity) }
                        .buttonStyle(.glassProminent).tint(DS.ink).controlSize(.large).disabled(running)
                    if running { Button("Stop and keep results", role: .destructive) { stop = true } }
                }
                if !summary.isEmpty { Section("Summary") { Text(summary).monospacedDigit() } }
                if let url = fileURL, !running { Section { ShareLink(item: url) { Label("Share results JSON", systemImage: "square.and.arrow.up") } } }
            }
            .navigationTitle("On-device eval")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button { dismiss() } label: { Image(systemName: "xmark") }.accessibilityLabel("Close") } }
        }
    }
    private func save() {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(evalSet == .v2 ? "ondevice-v2.json" : "ondevice-seed.json")
        try? ("[" + rows.joined(separator: ",\n") + "]\n").write(to: url, atomically: true, encoding: .utf8)
        fileURL = url
    }
    func runEval() async {
        let resource = evalSet == .v2 ? "eval/v2-device" : "eval/seed"
        guard let url = Bundle.main.url(forResource: resource, withExtension: "jsonl"), let text = try? String(contentsOf: url, encoding: .utf8) else { summary = "No \(resource).jsonl in the bundle (run scripts/spec-sync.sh, then rebuild)"; return }
        let lines = text.split(separator: "\n")
        running = true; stop = false; rows = []; fileURL = nil
        UIApplication.shared.isIdleTimerDisabled = true
        defer { UIApplication.shared.isIdleTimerDisabled = false; running = false; save() }
        var exact = 0, scored = 0, n = 0, onDevice = 0, totalMs = 0
        for line in lines {
            if stop { break }
            guard let o = try? JSON.parse(String(line)), let id = o["id"]?.str, let note = o["note"]?.str, let pk = o["pack"]?.str, let ci = o["card"],
                  let card = try? m.engine.caller.cards.compile(pk, CardInput.from(ci)) else { continue }
            let r = await m.engine.run(card: card, note: note, provider: m.provider, mode: .onlyOnDevice)
            n += 1; if r.inference?.source == "ON_DEVICE" { onDevice += 1; totalMs += r.inference?.latencyMs ?? 0 }
            let num: (Int?) -> JSON = { v in v.map { JSON.number(Double($0)) } ?? JSON.null }
            var fields: [(String, JSON)] = [("k", .string(o["k"]?.str ?? "A")), ("id", .string(id)), ("cs", num(r.result.cs)), ("modelCs", num(r.result.modelCs)),
                ("defect", r.result.defect.map { JSON.string($0) } ?? JSON.null), ("label", .string(r.result.confidence.label)),
                ("flagged", .array(r.result.checklist.filter { !$0.present }.map { JSON.number(Double($0.id)) })),
                ("source", .string(r.inference?.source ?? "NONE")), ("model", .string(r.inference?.modelId ?? "")), ("latencyMs", num(r.inference?.latencyMs)),
                ("promptTokens", .number(Double(r.prompt.budget.total))), ("status", .string(r.status)), ("schemaValid", .bool(r.schemaValid)),
                ("parseErrors", .array(r.parseErrors.map { JSON.string($0) })), ("raw", .string(r.rawText)), ("error", r.error.map { JSON.string($0) } ?? JSON.null)]
            // The seed file carries its gold label; the v2 file does not (it is scored on the Mac).
            if let gold = o["cs"]?.int { fields.append(("gold", .number(Double(gold)))); scored += 1; if r.result.cs == gold { exact += 1 } }
            rows.append(JSON.object(fields).description)
            if rows.count % 20 == 0 { save() }
            // Stop early when the on-device model is not answering at all (Apple Intelligence off or still downloading).
            if n == 5 && onDevice == 0 { summary = "The on-device model answered none of the first 5 calls (\(r.error ?? r.status)). Check Settings > Apple Intelligence & Siri, then run again."; return }
            summary = "\(n)/\(lines.count) calls · answered on device \(onDevice) · mean latency \(onDevice > 0 ? totalMs / onDevice : 0) ms" + (scored > 0 ? " · exact CS \(exact)/\(scored)" : "")
        }
    }
}
