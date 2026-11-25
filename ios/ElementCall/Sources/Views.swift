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
                                Text(v == nil ? "\(b.id) · \(rated) of \(b.elements.count) rated" : v?.reportJSON != nil ? "Sent" : "Saved on this phone")
                                    .font(.subheadline).foregroundStyle(DS.t2)
                            }
                        }
                        .padding(.vertical, 4)
                    }
                    .accessibilityIdentifier("bridge-\(b.id)")
                }
            } header: {
                Text("\(route.count) bridges · \(done) done")
            } footer: {
                if let msg = m.message { Text(msg).foregroundStyle(DS.t2) }
            }
        }
        .navigationTitle("Today")
        .navigationBarTitleDisplayMode(.large)
        .toolbar {
            ToolbarItem(placement: .topBarLeading) { NetPill() }.sharedBackgroundVisibility(.hidden)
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
                    Text("\(b.id) · \(calls.count) of \(b.elements.count) rated").font(.subheadline.weight(calls.count == b.elements.count ? .semibold : .regular)).foregroundStyle(calls.count == b.elements.count ? DS.good : DS.t2)
                        .accessibilityIdentifier("rated-count")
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
                        // Shot 7 of the video: nothing has left the phone until there is signal.
                        Label(v.reportJSON != nil ? "Sent" : m.online ? "Saved on this phone. Sending now." : "Saved on this phone. Sends when signal returns.",
                              systemImage: v.reportJSON != nil ? "checkmark.circle.fill" : "iphone")
                            .font(.body.weight(.semibold)).foregroundStyle(v.reportJSON != nil ? DS.good : DS.t1).frame(maxWidth: .infinity, minHeight: 50)
                            .accessibilityIdentifier("visit-state")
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
    @State private var pressAt: Date?
    @State private var pressWasOn = false
    @FocusState private var typing: Bool

    var body: some View {
        if let card = m.card(sid, eid), let pack = m.spec.packs[card.pack] {
            let nm = m.partName(sid, eid)
            let shown = rated ?? m.engine.live(card, note)
            let items = shown.checklist.filter { $0.id != m.photoItem }
            let missing = items.filter { !$0.present }
            // The engine's own pick first (a note with no defect asks for the defect), then the pack's order.
            let first = shown.primary.flatMap { id in missing.first { $0.id == id } } ?? pack.priority.compactMap { id in missing.first { $0.id == id } }.first
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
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
            .toolbar { ToolbarItem(placement: .topBarTrailing) { NetPill() }.sharedBackgroundVisibility(.hidden) }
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
                Text(talk.on ? "Listening. Say what you see." : talk.available ? "Hold the mic and say what you see, or type." : "Type what you see.")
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
        if let run, phase == .ask { readBlock(run, first) }
        // While the question is up, the chips say what was read; the checklist returns when the inspector answers.
        if !note.trimmingCharacters(in: .whitespaces).isEmpty && phase != .ask {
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
            if let l = m.pastCycles(sid, eid).last, let cs {
                // "Was Fair in 2024": the change since the last inspection, in one look.
                (Text(cs == l.cs ? "Same as \(String(l.year))" : "Was \(m.word(l.cs, sid)) in \(String(l.year))") + Text(cs > l.cs ? " · worse" : cs < l.cs ? " · better" : ""))
                    .font(.subheadline.weight(.semibold)).foregroundStyle(cs > l.cs ? DS.sev : DS.t2)
                    .accessibilityIdentifier("was")
            }
            readBlock(run, nil, r)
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
            // Hold the mic to talk, let go to rate. A tap starts or stops listening instead.
            // The bar keeps its shape while listening, so the press is not lost to a view swap.
            HStack(spacing: 10) {
                Group {
                    if talk.on {
                        HStack(spacing: 6) {
                            Circle().fill(DS.sev).frame(width: 8, height: 8)
                            if let t0 = talk.started { Text(timerInterval: t0...Date.distantFuture, countsDown: false).monospacedDigit() }
                            if pressAt != nil { Text("Let go to rate").lineLimit(1) }
                        }
                        .font(.subheadline.weight(.semibold)).foregroundStyle(DS.t1)
                    } else if talk.available {
                        Text("Hold to talk").font(.subheadline).foregroundStyle(DS.t2)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                mic(card)
                Button(busy ? "Rating…" : "Rate it") { Task { await rate(card) } }
                    .buttonStyle(PrimaryButtonStyle())
                    .frame(maxWidth: .infinity)
                    .disabled((note.trimmingCharacters(in: .whitespaces).isEmpty && talk.interim.isEmpty) || busy)
                    .accessibilityIdentifier("rate")
            }
        }
    }

    @ViewBuilder func mic(_ card: Card) -> some View {
        let live = talk.on
        Image(systemName: talk.available ? "mic.fill" : "keyboard").font(.system(size: 28, weight: .semibold))
            .frame(width: 72, height: 72)
            .foregroundStyle(.white)
            .background(live ? DS.sev : DS.navy, in: Circle())
            .overlay(Circle().stroke(live ? DS.sev.opacity(0.3) : DS.navyBg, lineWidth: 6).padding(-3))
            .shadow(color: (live ? DS.sev : DS.navy).opacity(0.35), radius: 10, y: 6)
            .scaleEffect(pressAt != nil ? 1.08 : 1)
            .animation(.easeOut(duration: 0.15), value: pressAt != nil)
            .animation(.easeOut(duration: 0.2), value: live)
            .contentShape(Circle())
            .padding(.top, -14)
            // Infinite duration: "pressing" turns false on release (with a finite one it turns false when the hold time is reached).
            .onLongPressGesture(minimumDuration: .infinity, maximumDistance: 80, perform: {}, onPressingChanged: { down in
                if down {
                    pressAt = Date(); pressWasOn = talk.on
                    if !talk.available { typing = true; return }
                    typing = false
                    if !talk.on { listen() }
                } else {
                    let held = pressAt.map { Date().timeIntervalSince($0) } ?? 0
                    pressAt = nil
                    guard talk.available else { return }
                    if held >= 0.5 { Task { await rate(card) } }   // hold: let go to rate
                    else if pressWasOn && asked { Task { await rate(card) } }  // answering the question: tap again to rate
                    else if pressWasOn { talk.stop() }              // tap while listening: stop
                }
            })
            .accessibilityElement()
            .accessibilityAddTraits(.isButton)
            .accessibilityLabel(talk.available ? (live ? "Stop listening" : "Talk") : "Type")
            .accessibilityHint(talk.available ? "Hold to talk and let go to rate, or tap to start and stop." : "")
            .accessibilityAction { if !talk.available { typing = true } else if talk.on { talk.stop() } else { typing = false; listen() } }
            .accessibilityIdentifier("mic")
    }

    /// What the phone read from the note, as chips, and where the reading ran ("On this phone · 1.2 s").
    /// The model's name stays off the inspector's screens; the source and the measured time are shown.
    @ViewBuilder func readBlock(_ run: RunResult?, _ need: ChecklistItem?, _ shown: CallResult? = nil) -> some View {
        let r = shown ?? run?.result
        if let r {
            let measured: [String?] = [("width", "wide"), ("thickness", "left"), ("depth", "deep"), ("diameter", "across")].map { (p: (String, String)) -> String? in
                r.measurements.filter { $0.kind == p.0 }.map(\.value).max().map { "\(fmt($0)) in \(p.1)" }
            }
            let head: [String?] = [m.partName(sid, eid), r.defectName?.replacingOccurrences(of: #"\s*\(.*\)$"#, with: "", options: .regularExpression), r.q.map { "\(fmt($0)) \(r.unit)" }]
            let chips: [String?] = head + measured + [r.location]
            let shownChips = chips.compactMap { $0 }.filter { !$0.isEmpty }
            VStack(alignment: .leading, spacing: 8) {
                Flow(spacing: 6) {
                    ForEach(shownChips, id: \.self) { c in
                        Text(c).font(.subheadline.weight(.semibold)).foregroundStyle(DS.t1)
                            .padding(.horizontal, 10).frame(height: 30).background(DS.concrete, in: Capsule())
                    }
                    if let need {
                        Text(need.label.lowercased()).font(.subheadline).foregroundStyle(DS.t3)
                            .padding(.horizontal, 10).frame(height: 30)
                            .overlay(Capsule().strokeBorder(DS.t3, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
                    }
                }
                Label(readBy(run), systemImage: run?.inference?.source == "IN_CLOUD" ? "cloud" : "iphone")
                    .font(.footnote.weight(.semibold)).foregroundStyle(DS.t2)
                    .accessibilityIdentifier("read-by")
            }
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("read")
        }
    }

    func readBy(_ run: RunResult?) -> String {
        guard let i = run?.inference else { return "Worked out in code" }
        let t = String(format: "%.1f s", Double(i.latencyMs) / 1000)
        switch i.source {
        case "ON_DEVICE": return "On this phone · \(t)"
        case "IN_CLOUD": return "In the cloud · \(t)"
        case "FIXTURE": return "Recorded answer · \(t)"
        default: return "Demo answer, no model"
        }
    }

    /// The phone rates the part (no signal needed), then asks once for the detail the rating still needs.
    func rate(_ card: Card) async {
        guard !busy else { return }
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
        // No defect read yet: the engine's own question ("I didn't catch a defect. What did you see?") comes first.
        let q = (first.key == "defect" ? rated?.ask : nil) ?? run.flatMap { m.askOf($0.rawText) } ?? fallbackAsk(first.key, nm)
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

/// Signal status in the navigation bar (its own capsule, so the bar's glass is hidden behind it): shown only with no signal or
/// visits waiting. Work is saved on the phone either way; the Today rows and the Sent tab say what waits.
struct NetPill: View {
    @EnvironmentObject var m: AppModel
    var body: some View {
        let n = m.waitingCount
        if !m.online || n > 0 {
            HStack(spacing: 5) {
                if m.online { ProgressView().controlSize(.mini) } else { Image(systemName: "antenna.radiowaves.left.and.right.slash") }
                Text(m.online ? "Sending" : "No signal")
            }
            .font(.footnote.weight(.semibold))
            .padding(.horizontal, 10).padding(.vertical, 4)
            .foregroundStyle(m.online ? DS.good : DS.t1)
            .background(m.online ? DS.goodBg : DS.navyBg, in: Capsule())
            .fixedSize()
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(m.online ? "Sending \(n == 1 ? "1 visit" : "\(n) visits")" : "No signal. Saved on this phone" + (n > 0 ? ", \(n) to send" : ""))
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
                    Label(ledger(sid), systemImage: "iphone").font(.footnote.monospacedDigit()).foregroundStyle(DS.t2)
                        .accessibilityIdentifier("ledger")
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
    /// Where this visit ran, counted from the saved records: "4 rated on this phone · 1 cloud call". Same rule as web/app/src/ledger.ts.
    func ledger(_ sid: String) -> String {
        let calls = m.state.latestCalls(sid)
        let cloudParts = calls.filter { $0.source == "IN_CLOUD" }.count
        let replay = calls.filter { $0.source == "FIXTURE" }.count
        let by = m.state.visit(sid)?.reportBy
        let cloud = cloudParts + (by != nil && by != "code" ? 1 : 0)
        var parts = ["\(calls.count - cloudParts - replay) rated on this phone", "\(cloud) cloud call\(cloud == 1 ? "" : "s")"]
        if replay > 0 { parts.append("\(replay) recorded answer\(replay == 1 ? "" : "s")") }
        if by == "code" { parts.append("report worked out in code") }
        return parts.joined(separator: " · ")
    }
}
