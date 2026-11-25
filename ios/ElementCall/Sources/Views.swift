import ElementCore
import SwiftUI

// The inspector's phone, voice first. Same screens as the web phone (web/app/src/Try.tsx):
//   Today (route) → Bridge (part tiles, Still Good, Done with this bridge) → Part (talk, one follow-up question, rating, Save)
//   Sent (finished visits) → Report (what the one cloud call per visit wrote, in a dashed card).
// Words only: Good, Fair, Poor, Severe. No photos. The phone never names which model ran; the system status bar already shows signal.

enum RootTab: Hashable { case today, sent }
enum Dest: Hashable { case bridge(String), part(String, String), report(String) }

struct RootView: View {
    @EnvironmentObject var m: AppModel
    @State private var tab: RootTab = .today
    @State private var todayPath: [Dest] = []
    @State private var sentPath: [Dest] = []
    var body: some View {
        TabView(selection: $tab) {
            Tab("Today", systemImage: "calendar", value: RootTab.today) {
                NavigationStack(path: $todayPath) { TodayView().navigationDestination(for: Dest.self) { destination($0) } }
            }
            Tab("Sent", systemImage: "paperplane", value: RootTab.sent) {
                NavigationStack(path: $sentPath) { SentView().navigationDestination(for: Dest.self) { destination($0) } }
            }
            .badge(m.waitingCount)
        }
        .tabViewBottomAccessory {
            // One tap from anywhere: talk about the next part on today's route.
            Button { nextPart() } label: { Label(m.nextPart == nil ? "Route done" : "Talk about the next part", systemImage: "mic.fill").font(.subheadline.weight(.semibold)) }
                .disabled(m.nextPart == nil)
                .accessibilityIdentifier("dock-mic")
        }
        .tint(DS.link)
    }
    @ViewBuilder func destination(_ d: Dest) -> some View {
        switch d {
        case .bridge(let sid): BridgeView(sid: sid)
        case .part(let sid, let eid): PartView(sid: sid, eid: eid)
        case .report(let sid): ReportView(sid: sid)
        }
    }
    func nextPart() {
        guard let next = m.nextPart else { return }
        tab = .today; todayPath = [.bridge(next.0), .part(next.0, next.1)]
    }
}

extension AppModel {
    func pack(_ sid: String) -> RulePack? { state.bridge(sid).flatMap { spec.packs[$0.pack] } }
    func word(_ cs: Int?, _ sid: String) -> String { cs.flatMap { pack(sid)?.levels[String($0)] } ?? "Not rated" }
    func partName(_ sid: String, _ eid: String) -> String {
        var n = (pack(sid)?.element(eid)?.name ?? eid).components(separatedBy: ",")[0]
        if n.hasPrefix("Open ") { n.removeFirst(5) }
        let first = n.components(separatedBy: "/")[0]
        return first.prefix(1).uppercased() + first.dropFirst()
    }
    /// The first unrated part on a bridge the inspector has not finished.
    var nextPart: (String, String)? {
        for b in state.route where state.visit(b.id) == nil {
            let rated = Set(state.latestCalls(b.id).map { $0.elementId })
            if let e = b.elements.first(where: { !rated.contains($0.id) }) { return (b.id, e.id) }
        }
        return nil
    }
    var waitingCount: Int { state.waitingVisits.count }
    func pastCycles(_ sid: String, _ eid: String) -> [HistoryRec] { state.history.filter { $0.structureId == sid && $0.elementId == eid }.sorted { $0.year < $1.year } }
}

// MARK: Today
struct TodayView: View {
    @EnvironmentObject var m: AppModel
    @State private var showEval = false
    @State private var confirmReset = false
    var body: some View {
        let route = m.state.route
        let done = route.filter { m.state.visit($0.id) != nil }.count
        List {
            Section {
                ForEach(route) { b in
                    let v = m.state.visit(b.id)
                    let rated = m.state.latestCalls(b.id).count
                    NavigationLink(value: Dest.bridge(b.id)) {
                        HStack(spacing: 14) {
                            Ring(done: v != nil ? b.elements.count : rated, total: b.elements.count)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(b.name).font(.body.weight(.semibold)).foregroundStyle(DS.t1)
                                Text(v == nil ? "\(b.id) · \(rated) of \(b.elements.count) parts" : v?.reportJSON != nil ? "Done and sent" : "Done, sends when there's signal")
                                    .font(.subheadline).foregroundStyle(DS.t2)
                            }
                        }
                        .padding(.vertical, 4)
                    }
                    .accessibilityIdentifier("bridge-\(b.id)")
                }
            } header: {
                VStack(alignment: .leading, spacing: 8) {
                    NetPill()
                    Text("\(route.count) bridges · \(done) done")
                }
            } footer: {
                if let msg = m.message { Text(msg).foregroundStyle(DS.t2) }
            }
        }
        .navigationTitle("Today")
        .navigationBarTitleDisplayMode(.large)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                // Developer tools only. The inspector's screens never name the model.
                Menu {
                    Section(m.providerLabel) {
                        Button { showEval = true } label: { Label("On-device eval", systemImage: "gauge.with.dots.needle.33percent") }
                    }
                    Section("District data: \(m.districtSource)") {
                        Button(role: .destructive) { confirmReset = true } label: { Label("Reset demo", systemImage: "arrow.counterclockwise") }
                    }
                } label: { Label("More", systemImage: "ellipsis") }
                .accessibilityIdentifier("more")
            }
        }
        .confirmationDialog("Reset the demo?", isPresented: $confirmReset, titleVisibility: .visible) {
            Button("Reset demo", role: .destructive) { m.resetDemo() }
        } message: { Text("This removes the ratings made on this phone and starts the route again.") }
        .sheet(isPresented: $showEval) { EvalView() }
    }
}

// MARK: Bridge
struct BridgeView: View {
    @EnvironmentObject var m: AppModel
    let sid: String
    var body: some View {
        if let b = m.state.bridge(sid) {
            let calls = m.state.latestCalls(sid)
            let v = m.state.visit(sid)
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text("\(b.id) · \(calls.count) of \(b.elements.count) parts").font(.subheadline).foregroundStyle(DS.t2)
                    LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                        ForEach(b.elements, id: \.id) { e in PartTile(sid: sid, e: e, call: calls.first { $0.elementId == e.id }) }
                    }
                    if !calls.isEmpty && calls.count < b.elements.count && v == nil {
                        Text("Parts you skip are listed as not inspected.").font(.footnote).foregroundStyle(DS.t2)
                    }
                }
                .padding(.horizontal, 20).padding(.top, 4).padding(.bottom, 24)
            }
            .background(DS.bg)
            .safeAreaInset(edge: .bottom) {
                Group {
                    if let v {
                        Label(v.reportJSON != nil ? "Done and sent" : "Done, sends when there's signal", systemImage: "checkmark")
                            .font(.body.weight(.semibold)).foregroundStyle(DS.t2).frame(maxWidth: .infinity, minHeight: 50)
                    } else {
                        Button("Done with this bridge") { m.finishVisit(sid) }
                            .buttonStyle(PrimaryButtonStyle()).disabled(calls.isEmpty)
                            .accessibilityIdentifier("finish")
                    }
                }
                .padding(.horizontal, 20).padding(.vertical, 8).background(.bar)
            }
            .navigationTitle(b.name)
            .navigationBarTitleDisplayMode(.large)
        }
    }
}

struct PartTile: View {
    @EnvironmentObject var m: AppModel
    let sid: String
    let e: ElementRec
    let call: CallRec?
    var body: some View {
        let nm = m.partName(sid, e.id)
        let last = m.pastCycles(sid, e.id).last
        ZStack(alignment: .bottomLeading) {
            NavigationLink(value: Dest.part(sid, e.id)) {
                VStack(alignment: .leading, spacing: 6) {
                    Image(systemName: partSymbol(nm)).font(.title3).foregroundStyle(DS.steel)
                    Text(nm).font(.body.weight(.semibold)).foregroundStyle(DS.t1).lineLimit(2).multilineTextAlignment(.leading)
                    Spacer(minLength: 0)
                    if let c = call {
                        HStack(spacing: 6) { Circle().fill(DS.cs(c.cs)).frame(width: 8, height: 8); Text(m.word(c.cs, sid)).font(.subheadline.weight(.semibold)).foregroundStyle(DS.cs(c.cs)) }
                    } else if last?.cs != 1 {
                        Text(last.map { "\(m.word($0.cs, sid)) in \(String($0.year))" } ?? "First inspection").font(.subheadline).foregroundStyle(DS.t2)
                    } else {
                        Color.clear.frame(height: 30)
                    }
                }
                .padding(14)
                .frame(maxWidth: .infinity, minHeight: 128, alignment: .topLeading)
                .background(call != nil ? DS.concrete : DS.card, in: RoundedRectangle(cornerRadius: 16))
                .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(DS.sep, lineWidth: call != nil ? 0 : 1))
            }
            .buttonStyle(.plain)
            .accessibilityLabel(call != nil ? "Redo the \(nm)" : "Talk about the \(nm)")
            .accessibilityIdentifier("part-\(e.id)")
            // Good last time: one tap says nothing has changed, no talking needed.
            if call == nil, last?.cs == 1 {
                Button { m.stillGood(sid: sid, eid: e.id) } label: {
                    Label("Still Good", systemImage: "checkmark").font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 10).frame(height: 30)
                        .foregroundStyle(DS.good).background(DS.goodBg, in: Capsule())
                }
                .buttonStyle(.plain)
                .padding(14)
                .accessibilityIdentifier("good-\(e.id)")
            }
        }
    }
}

// MARK: Part (talk, one question, rating)
struct PartView: View {
    enum Phase { case talk, ask, rated }
    @EnvironmentObject var m: AppModel
    @Environment(\.dismiss) private var dismiss
    let sid: String
    let eid: String
    @StateObject private var talk = Talk()
    @State private var note = ""
    @State private var phase: Phase = .talk
    @State private var run: RunResult?
    @State private var rated: CallResult?
    @State private var asked = false
    @State private var busy = false
    @State private var pick: Int?
    @FocusState private var typing: Bool

    var body: some View {
        if let card = m.card(sid, eid), let pack = m.spec.packs[card.pack] {
            let nm = m.partName(sid, eid)
            let shown = rated ?? m.engine.live(card, note)
            let items = shown.checklist.filter { $0.id != m.photoItem }
            let missing = items.filter { !$0.present }
            let first = pack.priority.compactMap { id in missing.first { $0.id == id } }.first
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    NetPill()
                    lastTime(pack)
                    if phase == .rated { ratedView(shown, missing, pack) } else { talkView(items, first) }
                }
                .padding(.horizontal, 20).padding(.top, 4).padding(.bottom, 24)
            }
            .scrollDismissesKeyboard(.interactively)
            .background(DS.bg)
            .safeAreaInset(edge: .bottom) { bottomBar(card, shown).padding(.horizontal, 20).padding(.vertical, 8).background(.bar) }
            .navigationTitle(nm)
            .navigationBarTitleDisplayMode(.inline)
            .onAppear { if talk.available && note.isEmpty { listen() } }
            .onDisappear { talk.stop() }
            .sheet(isPresented: Binding(get: { phase == .ask && first != nil }, set: { if !$0 && phase == .ask { phase = .rated } })) {
                if let first { askSheet(first, nm, pack) }
            }
        }
    }

    func listen() { talk.start { t in note = note.isEmpty ? t : note.trimmingCharacters(in: .whitespaces) + " " + t } }

    @ViewBuilder func lastTime(_ pack: RulePack) -> some View {
        if let l = m.pastCycles(sid, eid).last {
            (Text("Last time, \(String(l.year)): ") + Text(m.word(l.cs, sid)).fontWeight(.semibold).foregroundColor(DS.cs(l.cs)) + Text(". \(l.note)"))
                .font(.subheadline).foregroundStyle(DS.t2)
        } else {
            Text("No past inspection on record for this part.").font(.subheadline).foregroundStyle(DS.t2)
        }
    }

    @ViewBuilder func talkView(_ items: [ChecklistItem], _ first: ChecklistItem?) -> some View {
        ZStack(alignment: .topLeading) {
            if note.isEmpty && talk.interim.isEmpty {
                Text(talk.on ? "Listening. Say what you see." : "Say or type what you see.")
                    .foregroundStyle(DS.t3).padding(.horizontal, 14).padding(.vertical, 12).allowsHitTesting(false)
            }
            TextEditor(text: $note)
                .focused($typing)
                .scrollContentBackground(.hidden)
                .padding(.horizontal, 9).padding(.vertical, 4)
                .frame(minHeight: 120)
                .accessibilityLabel("What you see")
                .accessibilityIdentifier("note")
                .onChange(of: typing) { _, t in if t { talk.stop() } }
        }
        .background(DS.concrete, in: RoundedRectangle(cornerRadius: 14))
        if talk.on && !talk.interim.isEmpty {
            Text(talk.interim).font(.body).foregroundStyle(DS.t2).accessibilityIdentifier("interim")
        }
        let demos = m.state.bridge(sid)?.demoNotes.filter { $0.elementId == eid } ?? []
        if note.isEmpty {
            ForEach(demos, id: \.note) { d in
                Button("Use the demo note: “\(d.note)”") { talk.stop(); note = d.note }
                    .font(.footnote).tint(DS.link).lineLimit(2)
            }
        }
        if !note.trimmingCharacters(in: .whitespaces).isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                Text("What I have so far").font(.footnote.weight(.semibold)).foregroundStyle(DS.t2)
                Panel {
                    if items.isEmpty { Text("Nothing more needed.").font(.subheadline) }
                    ForEach(items, id: \.id) { c in
                        HStack(spacing: 10) {
                            Image(systemName: c.present ? "checkmark.circle.fill" : "circle").foregroundStyle(c.present ? DS.good : DS.t3)
                            Text(c.label).font(.subheadline).foregroundStyle(DS.t1)
                            Spacer(minLength: 4)
                            if !c.present && c.id == first?.id { StillNeeded() }
                        }
                        .accessibilityElement(children: .combine)
                        .accessibilityValue(c.present ? "have it" : "missing")
                    }
                }
                .accessibilityIdentifier("checklist")
            }
            .animation(.easeOut(duration: 0.2), value: items.map { $0.present })
        }
    }

    @ViewBuilder func ratedView(_ r: CallResult, _ missing: [ChecklistItem], _ pack: RulePack) -> some View {
        let cs = pick ?? r.cs
        VStack(alignment: .leading, spacing: 14) {
            Text(pick != nil && pick != r.cs ? "YOUR RATING" : "SUGGESTED RATING").font(.footnote.weight(.semibold)).foregroundStyle(DS.t2).tracking(0.6)
            CondLabel(cs: cs, word: m.word(cs, sid), large: true)
            let facts = [r.defectName, r.q.map { "\(fmt($0)) \(r.unit)" }, r.location].compactMap { $0 }
            if !facts.isEmpty { Text(facts.joined(separator: " · ")).font(.subheadline).foregroundStyle(DS.t1) }
            if let l = m.pastCycles(sid, eid).last, let cs {
                Text(cs > l.cs ? "Worse than \(String(l.year)), when it was \(m.word(l.cs, sid))." : cs < l.cs ? "Better than \(String(l.year)), when it was \(m.word(l.cs, sid))." : "Same as \(String(l.year)).")
                    .font(.subheadline).foregroundStyle(DS.t2)
            }
            if r.critical {
                Panel(tint: DS.sevBg) { Label("Tell the engineer before you leave the site.", systemImage: "exclamationmark.octagon.fill").font(.subheadline.weight(.semibold)).foregroundStyle(DS.sev) }
            }
            if !missing.isEmpty {
                Panel {
                    Text("Saved without").font(.footnote.weight(.semibold)).foregroundStyle(DS.t2)
                    Text("\(missing.map { $0.label }.joined(separator: ", ")). The report shows it as missing.").font(.subheadline)
                }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("rated")
    }

    @ViewBuilder func bottomBar(_ card: Card, _ shown: CallResult) -> some View {
        if phase == .rated {
            let cs = pick ?? shown.cs
            VStack(spacing: 10) {
                Text(pick != nil && pick != shown.cs ? "You changed it from \(m.word(shown.cs, sid))." : "Suggested on this phone. You decide.")
                    .font(.footnote).foregroundStyle(DS.t2)
                HStack(spacing: 6) {
                    ForEach(1...4, id: \.self) { k in
                        Button(m.word(k, sid)) { pick = k == shown.cs ? nil : k }
                            .font(.subheadline.weight(.semibold))
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .foregroundStyle(cs == k ? Color.white : DS.t2)
                            .background(cs == k ? DS.cs(k) : DS.concrete, in: RoundedRectangle(cornerRadius: 10))
                            .accessibilityAddTraits(cs == k ? .isSelected : [])
                            .accessibilityIdentifier("pick-\(k)")
                    }
                }
                Button("Save as \(m.word(cs, sid))") { m.save(sid: sid, card: card, note: note, result: shown, run: run, cs: pick); dismiss() }
                    .buttonStyle(PrimaryButtonStyle()).accessibilityIdentifier("save")
            }
        } else {
            HStack(spacing: 10) {
                if talk.on {
                    Button { Task { await rate(card) } } label: {
                        HStack(spacing: 10) {
                            Circle().fill(DS.sev).frame(width: 10, height: 10)
                            if let t0 = talk.started {
                                Text(timerInterval: t0...Date.distantFuture, countsDown: false).monospacedDigit()
                            }
                            Text("Stop and rate")
                        }
                    }
                    .buttonStyle(PrimaryButtonStyle()).accessibilityLabel("Stop and rate")
                } else {
                    // Same as the web phone: a big mic in the middle is the main control, "Rate it" beside it.
                    Color.clear.frame(maxWidth: .infinity, maxHeight: 1)
                    Button { if talk.available { typing = false; listen() } else { typing = true } } label: {
                        Image(systemName: talk.available ? "mic.fill" : "keyboard").font(.system(size: 28, weight: .semibold))
                            .frame(width: 72, height: 72)
                            .foregroundStyle(.white)
                            .background(DS.navy, in: Circle())
                            .overlay(Circle().stroke(DS.navyBg, lineWidth: 6).padding(-3))
                            .shadow(color: DS.navy.opacity(0.35), radius: 10, y: 6)
                    }
                    .padding(.top, -14)
                    .accessibilityLabel(talk.available ? "Talk" : "Type")
                    Button(busy ? "Rating…" : "Rate it") { Task { await rate(card) } }
                        .buttonStyle(PrimaryButtonStyle())
                        .frame(maxWidth: .infinity)
                        .disabled(note.trimmingCharacters(in: .whitespaces).isEmpty || busy)
                        .accessibilityIdentifier("rate")
                }
            }
        }
    }

    /// The phone rates the part (no signal needed), then asks once for the detail the rating still needs.
    func rate(_ card: Card) async {
        talk.stop(); typing = false
        guard !note.trimmingCharacters(in: .whitespaces).isEmpty else { return }
        busy = true
        let res = await m.run(card, note: note)
        run = res; rated = res.result; busy = false; pick = nil
        let need = res.result.checklist.contains { $0.id != m.photoItem && !$0.present }
        phase = need && !asked ? .ask : .rated
    }

    func reopen(_ extra: String = "") {
        asked = true; rated = nil; run = nil; phase = .talk
        if !extra.isEmpty { note = note.trimmingCharacters(in: .whitespaces) + " " + extra }
    }

    @ViewBuilder func askSheet(_ first: ChecklistItem, _ nm: String, _ pack: RulePack) -> some View {
        // The phone model writes the follow-up question; code falls back to a plain one. Never a photo request.
        let q = run.flatMap { m.askOf($0.rawText) } ?? fallbackAsk(first.key, nm)
        let why = m.plain(pack.evidence.first { $0.id == first.id }?.why ?? "", pack: pack.pack)
        VStack(alignment: .leading, spacing: 12) {
            Text(q).font(.title3.weight(.semibold)).foregroundStyle(DS.t1)
            if !why.isEmpty { Text(why).font(.subheadline).foregroundStyle(DS.t2) }
            Spacer(minLength: 4)
            if first.key == "engineer_notified" {
                Button("Yes, I told the engineer") { reopen("Engineer notified.") }.buttonStyle(SecondaryButtonStyle())
            }
            Button { reopen(); if talk.available { listen() } else { typing = true } } label: { Label("Answer", systemImage: "mic.fill") }
                .buttonStyle(PrimaryButtonStyle()).accessibilityIdentifier("answer")
            Button("Skip, save it as not recorded") { phase = .rated }
                .font(.body.weight(.semibold)).foregroundStyle(DS.link).frame(maxWidth: .infinity, minHeight: 44)
                .accessibilityIdentifier("skip")
        }
        .padding(24)
        .presentationDetents([.height(320), .medium])
        .presentationDragIndicator(.visible)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("ask")
    }

    /// The plain question for a missing detail when the model wrote none.
    func fallbackAsk(_ key: String, _ part: String) -> String {
        let p = part.lowercased()
        return ["defect": "What do you see on the \(p)?", "location": "Where on the \(p) is it?", "quantity": "How much of the \(p) does it cover?",
                "crack_width": "How wide is the widest crack?", "remaining_thickness": "What thickness of steel is left?", "spall_size": "How deep or wide is the spall?",
                "engineer_notified": "Have you told the engineer?"][key] ?? "Can you add the \(key.replacingOccurrences(of: "_", with: " "))?"
    }
}

/// Shown only with no signal or visits waiting: ratings are saved on the phone and sent later.
struct NetPill: View {
    @EnvironmentObject var m: AppModel
    var body: some View {
        let n = m.waitingCount
        if !m.online || n > 0 {
            HStack(spacing: 6) {
                if m.online { ProgressView().controlSize(.mini) } else { Image(systemName: "antenna.radiowaves.left.and.right.slash") }
                Text(m.online ? "Sending \(n == 1 ? "1 visit" : "\(n) visits")" : "No signal · saved on this phone" + (n > 0 ? " · \(n) to send" : ""))
            }
            .font(.caption.weight(.semibold)).textCase(nil)
            .padding(.horizontal, 10).padding(.vertical, 5)
            .foregroundStyle(m.online ? DS.good : DS.t1)
            .background(m.online ? DS.goodBg : DS.navyBg, in: Capsule())
            .accessibilityIdentifier("net")
        }
    }
}

// MARK: Sent
struct SentView: View {
    @EnvironmentObject var m: AppModel
    var body: some View {
        let mine = m.state.visits.sorted { $0.doneAt > $1.doneAt }
        List {
            if mine.isEmpty {
                ContentUnavailableView("Nothing sent yet", systemImage: "paperplane", description: Text("Finish a bridge and it shows here."))
                    .listRowBackground(Color.clear)
            } else {
                Section("Bridges") {
                    ForEach(mine, id: \.structureId) { v in
                        let name = m.state.bridge(v.structureId)?.name ?? v.structureId
                        if v.reportJSON != nil {
                            NavigationLink(value: Dest.report(v.structureId)) { row(name, "Sent. Tap to see the report.", "checkmark.circle.fill", DS.good) }
                                .accessibilityIdentifier("sent-\(v.structureId)")
                        } else {
                            row(name, m.online ? "Sending…" : "Waiting for signal", "paperplane", DS.t3)
                                .accessibilityIdentifier("sent-\(v.structureId)")
                        }
                    }
                }
            }
        }
        .navigationTitle("Sent")
        .navigationBarTitleDisplayMode(.large)
        .refreshable { await m.sync() }
    }
    func row(_ name: String, _ sub: String, _ icon: String, _ tint: Color) -> some View {
        HStack(spacing: 12) {
            Image(systemName: icon).foregroundStyle(tint).font(.title3)
            VStack(alignment: .leading, spacing: 2) {
                Text(name).font(.body.weight(.semibold)).foregroundStyle(DS.t1)
                Text(sub).font(.subheadline).foregroundStyle(DS.t2)
            }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }
}

// MARK: Report (what the one visit call wrote)
struct ReportView: View {
    @EnvironmentObject var m: AppModel
    let sid: String
    var body: some View {
        let b = m.state.bridge(sid)
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(sid).font(.subheadline).foregroundStyle(DS.t2)
                if let rep = m.report(sid) {
                    CloudCard(title: "Checked against past inspections") {
                        let moved = rep.changes.filter { $0.dir != "SAME" }
                        ForEach(moved, id: \.elementId) { Text($0.text).font(.subheadline).foregroundStyle(DS.t1) }
                        ForEach(rep.links, id: \.text) { Text($0.text).font(.subheadline).foregroundStyle(DS.t1) }
                        if moved.isEmpty && rep.links.isEmpty { Text("No change since last time.").font(.subheadline).foregroundStyle(DS.t1) }
                    }
                    if !rep.repairs.isEmpty {
                        Panel {
                            Label("Repairs, most urgent first", systemImage: "wrench.and.screwdriver").font(.footnote.weight(.semibold)).foregroundStyle(DS.t2)
                            ForEach(Array(rep.repairs.enumerated()), id: \.offset) { i, x in
                                HStack(alignment: .firstTextBaseline, spacing: 10) {
                                    Text("\(i + 1)").font(.subheadline.weight(.semibold)).monospacedDigit().foregroundStyle(DS.t3).frame(width: 16)
                                    Text(x.action).font(.subheadline).foregroundStyle(DS.t1)
                                    Spacer(minLength: 6)
                                    WhenTag(when: x.when)
                                }
                            }
                        }
                    }
                }
                Text("Your manager reads this and signs it off.").font(.footnote).foregroundStyle(DS.t2)
            }
            .padding(.horizontal, 20).padding(.bottom, 24)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("phone-report")
        }
        .background(DS.bg)
        .navigationTitle(b?.name ?? sid)
        .navigationBarTitleDisplayMode(.large)
    }
}
