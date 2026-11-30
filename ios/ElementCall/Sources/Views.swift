import ElementCore
import MapKit
import SwiftUI

// The inspection flow, voice first. Same screens as the web phone (web/app/src/Try.tsx):
//   Bridge (parts checklist, Still Good, Done with this bridge) → Part (hold to talk, one follow-up question as a chat
//   bubble, the rated card, Save) → Report (what the one cloud call per visit wrote, in a dashed card).
// Words only: Good, Fair, Poor, Severe. No photos. The phone never names which model ran.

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
    /// "Story Rd over Coyote Creek" → "Story Rd".
    func shortName(_ sid: String) -> String { state.bridge(sid)?.name.components(separatedBy: " over ").first ?? sid }
    /// The next route bridge not finished yet, after this one.
    func nextBridge(after sid: String) -> String? {
        let r = state.route; let i = r.firstIndex { $0.id == sid } ?? -1
        return (r.dropFirst(i + 1) + r.prefix(max(i, 0))).first { state.visit($0.id) == nil }?.id
    }
    func pastCycles(_ sid: String, _ eid: String) -> [HistoryRec] { state.history.filter { $0.structureId == sid && $0.elementId == eid }.sorted { $0.year < $1.year } }
    /// Worst condition on a bridge: today's ratings, else the last inspection's.
    func worst(_ sid: String) -> Int? {
        if let w = state.latestCalls(sid).compactMap(\.cs).max() { return w }
        let h = state.history.filter { $0.structureId == sid }; guard let y = h.map(\.year).max() else { return nil }
        return h.filter { $0.year == y }.map(\.cs).max()
    }
}

// MARK: Bridge
struct BridgeView: View {
    @EnvironmentObject var m: AppModel
    @EnvironmentObject var nav: Nav
    let sid: String
    var body: some View {
        if let b = m.state.bridge(sid) {
            let calls = m.state.latestCalls(sid)
            let v = m.state.visit(sid)
            let left = b.elements.count - calls.count
            List {
                Section {
                    HStack(spacing: DS.Space.l) {
                        VStack(alignment: .leading, spacing: DS.Space.s) {
                            Text(b.name).font(.title3.weight(.semibold)).foregroundStyle(DS.t1).fixedSize(horizontal: false, vertical: true)
                            Text("\(calls.count) of \(b.elements.count) rated").font(.headline).foregroundStyle(calls.count == b.elements.count ? DS.good : DS.t1)
                                .accessibilityIdentifier("rated-count")
                            Text("\(b.id) · \(b.owner)").font(.subheadline).foregroundStyle(DS.t2)
                            PartStrip(sid: sid).padding(.top, DS.Space.xs)
                        }
                        Ring(done: v != nil ? b.elements.count : calls.count, total: b.elements.count, size: 48)
                    }
                    .padding(.vertical, DS.Space.s)
                    if let p = bridgePoints[sid] {
                        Button { directions(p, b.name) } label: { Label("Directions", systemImage: "arrow.triangle.turn.up.right.diamond.fill").frame(minHeight: 36) }
                            .accessibilityIdentifier("directions")
                    }
                }
                Section {
                    ForEach(b.elements, id: \.id) { e in PartRow(sid: sid, e: e, call: calls.first { $0.elementId == e.id }, locked: v != nil) }
                } header: { Text("Parts") } footer: {
                    if v == nil && !calls.isEmpty && left > 0 { Text("Unrated parts are reported as not inspected.") }
                }
            }
            .listStyle(.insetGrouped)
            .safeAreaInset(edge: .bottom) { bottomBar(b, calls: calls, v: v, left: left).padding(.horizontal, DS.Space.l).padding(.vertical, DS.Space.s).background(.bar) }
            .sensoryFeedback(.success, trigger: v != nil)
            .navigationTitle(m.shortName(sid))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .topBarTrailing) { NetPill() }.sharedBackgroundVisibility(.hidden) }
        } else {
            ContentUnavailableView("Bridge not found", systemImage: "questionmark.square.dashed", description: Text("It may have left today's route."))
        }
    }

    /// One control at the bottom: Finish, then (once finished) where the report stands and Next bridge.
    @ViewBuilder func bottomBar(_ b: BridgeRec, calls: [CallRec], v: VisitRec?, left: Int) -> some View {
        if v != nil {
            HStack(spacing: DS.Space.m) {
                ReportStateLabel(state: m.reportState(sid)).font(.subheadline).lineLimit(2).accessibilityIdentifier("visit-state")
                Spacer(minLength: 8)
                if let next = m.nextBridge(after: sid) {
                    Button { nav.openBridge(next) } label: { Label("Next bridge", systemImage: "arrow.right").labelStyle(TrailingIcon()) }
                        .buttonStyle(.borderedProminent).tint(DS.navy).controlSize(.large).accessibilityIdentifier("next-bridge")
                } else if m.reportState(sid) != .waiting && m.reportState(sid) != .checking, m.state.visit(sid)?.reportJSON != nil {
                    NavigationLink(value: Dest.report(sid)) { Text("Report") }.buttonStyle(.borderedProminent).tint(DS.navy).controlSize(.large)
                }
            }
            .frame(minHeight: DS.tap)
        } else {
            Button { m.finishVisit(sid) } label: { Text(left > 0 && !calls.isEmpty ? "Finish · \(left) unrated" : "Finish bridge") }
                .buttonStyle(PrimaryButtonStyle()).disabled(calls.isEmpty)
                .accessibilityIdentifier("finish")
        }
    }

    func directions(_ p: CLLocationCoordinate2D, _ name: String) {
        let item = MKMapItem(location: CLLocation(latitude: p.latitude, longitude: p.longitude), address: nil)
        item.name = name
        item.openInMaps(launchOptions: [MKLaunchOptionsDirectionsModeKey: MKLaunchOptionsDirectionsModeDriving])
    }
}

struct TrailingIcon: LabelStyle {
    func makeBody(configuration: Configuration) -> some View { HStack(spacing: DS.Space.s) { configuration.title; configuration.icon } }
}

struct PartRow: View {
    @EnvironmentObject var m: AppModel
    let sid: String
    let e: ElementRec
    let call: CallRec?
    let locked: Bool
    var body: some View {
        let nm = m.partName(sid, e.id)
        let last = m.pastCycles(sid, e.id).last
        NavigationLink(value: Dest.part(sid, e.id)) {
            HStack(spacing: DS.Space.m) {
                Image(systemName: call != nil ? "checkmark" : partSymbol(nm)).font(.body.weight(.semibold))
                    .frame(width: 28, height: 28)
                    .foregroundStyle(call != nil ? DS.good : DS.steel)
                    .background(call != nil ? DS.goodBg : DS.concrete, in: RoundedRectangle(cornerRadius: DS.Radius.control))
                    .contentTransition(.symbolEffect(.replace))
                VStack(alignment: .leading, spacing: 2) {
                    Text(nm).font(.body.weight(.semibold)).foregroundStyle(DS.t1)
                    if let c = call { (Text(m.word(c.cs, sid)).fontWeight(.semibold).foregroundStyle(DS.cs(c.cs)) + Text(" · rated today").foregroundStyle(DS.t2)).font(.subheadline) }
                    else { Text(last.map { "\(m.word($0.cs, sid)) in \(String($0.year))" } ?? "First inspection").font(.subheadline).foregroundStyle(DS.t2) }
                }
                Spacer(minLength: 4)
                // Good last time: one tap says nothing has changed, no talking needed.
                if call == nil, last?.cs == 1, !locked {
                    Button { withAnimation(.smooth) { m.stillGood(sid: sid, eid: e.id) } } label: {
                        Label("Still Good", systemImage: "checkmark").labelStyle(.titleAndIcon).font(.subheadline.weight(.semibold)).lineLimit(1).fixedSize().padding(.horizontal, DS.Space.m).frame(minHeight: 34)
                            .foregroundStyle(DS.good).background(DS.goodBg, in: Capsule()).padding(.vertical, DS.Space.xs).contentShape(Rectangle())
                    }
                    .buttonStyle(.borderless)
                    .accessibilityIdentifier("good-\(e.id)")
                }
            }
            .padding(.vertical, DS.Space.xs)
        }
        .disabled(locked)
        .accessibilityLabel(call != nil ? "Redo the \(nm)" : "Talk about the \(nm)")
        .accessibilityIdentifier("part-\(e.id)")
        .swipeActions(edge: .trailing) {
            if call == nil, !locked { Button { m.stillGood(sid: sid, eid: e.id) } label: { Label("Still Good", systemImage: "checkmark") }.tint(DS.good) }
        }
        .contextMenu {
            if !locked { Button { m.stillGood(sid: sid, eid: e.id) } label: { Label("Mark Still Good", systemImage: "checkmark.circle") } }
            if let l = last { Text("Last time, \(String(l.year)): \(m.word(l.cs, sid))") }
        }
    }
}

// MARK: Part (talk, one question as a chat bubble, rating)
struct PartView: View {
    enum Phase { case talk, ask, rated }
    @EnvironmentObject var m: AppModel
    @Environment(\.dismiss) private var dismiss
    let sid: String
    let eid: String
    @StateObject private var talk = Talk()
    @State private var said: [String] = []      // what the inspector already sent, one bubble each
    @State private var note = ""                 // what is being said or typed now
    @State private var question: String?
    @State private var phase: Phase = .talk
    @State private var run: RunResult?
    @State private var rated: CallResult?
    @State private var busy = false
    @State private var pick: Int?
    @State private var pressAt: Date?
    @State private var pressWasOn = false
    @State private var ratedTick = 0
    /// Who wrote the follow-up question: the on-device model ("a" in its answer) or code's plain fallback.
    @State private var questionByModel = false
    @FocusState private var typing: Bool
    /// Bumped when the note should come into view: focus, or Answer reopening the composer.
    @State private var showNote = 0

    var full: String { (said + [note]).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }.joined(separator: " ") }

    var body: some View {
        if let card = m.card(sid, eid), let pack = m.spec.packs[card.pack] {
            let nm = m.partName(sid, eid)
            let shown = rated ?? m.engine.live(card, full)
            let items = shown.checklist.filter { $0.id != m.photoItem }
            let missing = items.filter { !$0.present }
            let first = shown.primary.flatMap { id in missing.first { $0.id == id } } ?? pack.priority.compactMap { id in missing.first { $0.id == id } }.first
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: DS.Space.m) {
                        lastTime()
                        if phase == .talk && said.isEmpty { speechStatus() }
                        ForEach(Array(said.enumerated()), id: \.offset) { _, t in bubble(t) }
                        if let q = question, let run, phase != .rated { askBubble(q, run) }
                        if talk.on { listening() }
                        if phase == .rated { ratedView(shown, missing).id("rated") } else { composer(items, first) }
                    }
                    .padding(.horizontal, DS.Space.l).padding(.top, DS.Space.xs).padding(.bottom, DS.Space.xl)
                    .animation(.smooth, value: said.count)
                    .animation(.smooth, value: phase)
                    // A tap on empty space puts the keyboard away; taps on the note and buttons still land on them.
                    .background { Color.clear.contentShape(Rectangle()).onTapGesture { typing = false } }
                }
                .onChange(of: phase) { _, p in if p == .rated { withAnimation { proxy.scrollTo("rated", anchor: .top) } } }
                .onChange(of: typing) { _, t in if t { showNote += 1 } }
                // Wait for the keyboard to finish rising, then bring the whole note above the mic bar.
                .onChange(of: showNote) { _, _ in
                    Task { try? await Task.sleep(for: .milliseconds(350)); withAnimation(.smooth) { proxy.scrollTo("note", anchor: .bottom) } }
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .background(Color(.systemGroupedBackground))
            .safeAreaInset(edge: .bottom, spacing: DS.Space.l) { bottomBar(card, shown).padding(.horizontal, DS.Space.l).padding(.top, DS.Space.s).padding(.bottom, DS.Space.s).background(.bar) }
            .navigationTitle(nm)
            .navigationBarTitleDisplayMode(.inline)
            // While typing, Done takes the network pill's place (as in Notes): with both, iOS dropped a long part name from
            // the title. A .keyboard toolbar isn't used: on iOS 26+ its floating Done leaves the suggestion row out of the
            // keyboard height, so the mic/Rate bar sat half under the keyboard.
            .toolbar {
                if typing { ToolbarItem(placement: .topBarTrailing) { Button("Done") { typing = false }.fontWeight(.semibold).accessibilityIdentifier("keyboard-done") } }
                else { ToolbarItem(placement: .topBarTrailing) { NetPill() }.sharedBackgroundVisibility(.hidden) }
            }
            .onDisappear { talk.stop() }
            // No speech on this phone (or no permission): say so above, and open the keyboard instead of a dead mic.
            .onAppear { AppleOnDeviceProvider.prewarm(); if !talk.available && phase == .talk && rated == nil { typing = true } }
            .sensoryFeedback(.success, trigger: ratedTick)
            .sensoryFeedback(.impact(weight: .medium), trigger: talk.on)
        }
    }

    /// Where speech runs, or why it can't: "On-device speech · offline", "Speech needs signal here · type".
    func speechStatus() -> some View {
        let st = talk.status
        return Label(st.text + (st.ok && !m.online ? " · offline" : ""), systemImage: st.icon)
            .font(.footnote.weight(.semibold)).foregroundStyle(st.ok ? DS.link : DS.t2)
            .padding(.horizontal, DS.Space.s).frame(minHeight: 28).background(st.ok ? DS.navyBg : DS.concrete, in: Capsule())
            .accessibilityIdentifier("speech-status")
    }

    func listen() { talk.start { t in note = note.isEmpty ? t : note.trimmingCharacters(in: .whitespaces) + " " + t } }

    @ViewBuilder func lastTime() -> some View {
        HStack(alignment: .top, spacing: DS.Space.s) {
            Image(systemName: "clock.arrow.circlepath").foregroundStyle(DS.t3)
            if let l = m.pastCycles(sid, eid).last {
                (Text("Last time, \(String(l.year)): ") + Text(m.word(l.cs, sid)).fontWeight(.semibold).foregroundColor(DS.cs(l.cs)) + Text(". \(l.note)")).foregroundStyle(DS.t2)
            } else { Text("No past inspection on record for this part.").foregroundStyle(DS.t2) }
        }
        .font(.subheadline).padding(DS.Space.m).frame(maxWidth: .infinity, alignment: .leading)
        .background(DS.card, in: RoundedRectangle(cornerRadius: DS.Radius.phone))
        // Text, not empty space: a tap here also puts the keyboard away (the background gesture sits behind it).
        .contentShape(Rectangle()).onTapGesture { typing = false }
        .accessibilityIdentifier("last-time")
    }

    func bubble(_ t: String) -> some View {
        HStack { Spacer(minLength: 40)
            Text(t).font(.body).foregroundStyle(.white).padding(.horizontal, DS.Space.m).padding(.vertical, DS.Space.s)
                .background(DS.navy, in: UnevenRoundedRectangle(topLeadingRadius: 20, bottomLeadingRadius: 20, bottomTrailingRadius: 6, topTrailingRadius: 20)) }
            .contentShape(Rectangle()).onTapGesture { typing = false }
            .transition(.move(edge: .trailing).combined(with: .opacity))
    }

    @ViewBuilder func askBubble(_ q: String, _ run: RunResult) -> some View {
        VStack(alignment: .leading, spacing: DS.Space.s) {
            HStack { VStack(alignment: .leading, spacing: DS.Space.xs) {
                Label(questionByModel ? (run.inference?.source == "IN_CLOUD" ? "Asked by the cloud model" : "Asked by the on-device model") : "One more detail",
                      systemImage: questionByModel ? (run.inference?.source == "IN_CLOUD" ? "cloud" : "iphone") : "questionmark.bubble").font(.caption.weight(.semibold)).foregroundStyle(DS.t3)
                Text(q).font(.title3.weight(.semibold)).foregroundStyle(DS.t1)
            }
            .padding(.horizontal, DS.Space.m).padding(.vertical, DS.Space.m)
            .background(DS.card, in: UnevenRoundedRectangle(topLeadingRadius: 20, bottomLeadingRadius: 6, bottomTrailingRadius: 20, topTrailingRadius: 20))
            Spacer(minLength: 24) }
            if phase == .ask {
                HStack(spacing: DS.Space.s) {
                    if needKey == "engineer_notified" {
                        Button("Yes, told them") { reopen("Engineer notified."); Task { await rateFromSaved() } }.buttonStyle(SecondaryButtonStyle())
                    }
                    Button { reopen(); if talk.available { listen(); showNote += 1 } else { typing = true } } label: { Label("Answer", systemImage: "mic.fill") }
                        .buttonStyle(PrimaryButtonStyle()).accessibilityIdentifier("answer")
                    Button("Skip") { withAnimation(.spring(response: 0.45, dampingFraction: 0.75)) { phase = .rated }; ratedTick += 1 }
                        .buttonStyle(SecondaryButtonStyle()).accessibilityIdentifier("skip")
                }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("ask")
        .transition(.move(edge: .leading).combined(with: .opacity))
    }
    @State private var needKey: String?

    func listening() -> some View {
        HStack { Spacer(minLength: 40)
            VStack(alignment: .trailing, spacing: DS.Space.s) {
                Text(talk.interim.isEmpty ? (note.isEmpty ? "Listening…" : note) : talk.interim).foregroundStyle(.white.opacity(talk.interim.isEmpty && note.isEmpty ? 0.7 : 1))
                Waveform(level: talk.level).frame(width: 150, height: 26)
            }
            .padding(.horizontal, DS.Space.m).padding(.vertical, DS.Space.s)
            .background(DS.navy, in: UnevenRoundedRectangle(topLeadingRadius: 20, bottomLeadingRadius: 20, bottomTrailingRadius: 6, topTrailingRadius: 20))
        }
        .accessibilityIdentifier("interim")
    }

    @ViewBuilder func composer(_ items: [ChecklistItem], _ first: ChecklistItem?) -> some View {
        ZStack(alignment: .topLeading) {
            if note.isEmpty {
                Text(!said.isEmpty ? "Add the detail" : talk.available ? "Hold the mic and say what you see" : "Type what you see")
                    .foregroundStyle(DS.t3).padding(.horizontal, DS.Space.m).padding(.vertical, DS.Space.m).allowsHitTesting(false)
            }
            TextEditor(text: $note)
                .focused($typing).scrollContentBackground(.hidden)
                .padding(.horizontal, DS.Space.s).padding(.vertical, DS.Space.xs).frame(minHeight: 96)
                .accessibilityLabel("What you see").accessibilityIdentifier("note")
                .onChange(of: typing) { _, t in if t { talk.stop() } }
        }
        .background(DS.card, in: RoundedRectangle(cornerRadius: DS.Radius.phone))
        .id("note")
        let demos = m.state.bridge(sid)?.demoNotes.filter { $0.elementId == eid } ?? []
        if full.isEmpty {
            ForEach(demos, id: \.note) { d in
                Button { talk.stop(); note = d.note } label: { Label("Demo note: “\(d.note)”", systemImage: "text.badge.plus").multilineTextAlignment(.leading) }
                    .font(.footnote.weight(.semibold)).tint(DS.link).lineLimit(2)
            }
        }
        // The checklist fills in as the inspector talks: what the phone has, and the one thing it still needs.
        if !full.trimmingCharacters(in: .whitespaces).isEmpty && phase == .talk {
            VStack(alignment: .leading, spacing: DS.Space.s) {
                // These ticks are code, not the model: the note reader runs on every word (instant, no model call).
                // The on-device model rates the part when you let go of the mic or tap Rate.
                HStack(alignment: .firstTextBaseline) {
                    Text("Heard so far").font(.footnote.weight(.semibold)).foregroundStyle(DS.t2)
                    Spacer()
                    Label("Instant check, no AI", systemImage: "bolt.fill").font(.caption.weight(.semibold)).foregroundStyle(DS.t3).accessibilityIdentifier("instant-check")
                }
                .padding(.top, DS.Space.s)
                Panel {
                    if items.isEmpty { Text("Nothing more needed.").font(.subheadline) }
                    ForEach(items, id: \.id) { c in
                        HStack(spacing: DS.Space.s) {
                            Image(systemName: c.present ? "checkmark.circle.fill" : "circle").foregroundStyle(c.present ? DS.good : DS.t3).contentTransition(.symbolEffect(.replace))
                            Text(c.label).font(.subheadline).foregroundStyle(DS.t1)
                            Spacer(minLength: 4)
                            if !c.present && c.id == first?.id { StillNeeded() }
                        }
                        .accessibilityElement(children: .combine).accessibilityValue(c.present ? "have it" : "missing")
                    }
                }
                .accessibilityIdentifier("checklist")
            }
            .animation(.easeOut(duration: 0.2), value: items.map { $0.present })
        }
    }

    @ViewBuilder func ratedView(_ r: CallResult, _ missing: [ChecklistItem]) -> some View {
        let cs = pick ?? r.cs
        VStack(alignment: .leading, spacing: DS.Space.m) {
            VStack(alignment: .leading, spacing: DS.Space.s) {
                Label(pick != nil && pick != r.cs ? "Your rating" : "Suggested rating", systemImage: "checkmark").font(.footnote.weight(.semibold)).foregroundStyle(DS.t3).labelStyle(TintedIcon(tint: DS.good))
                Text(m.word(cs, sid)).font(.title2.weight(.semibold)).foregroundStyle(DS.cs(cs)).contentTransition(.numericText())
                CondBar(cs: cs, width: nil, height: 8)
                if let l = m.pastCycles(sid, eid).last, let cs {
                    Label(cs == l.cs ? "Same as \(String(l.year))" : "Was \(m.word(l.cs, sid)) in \(String(l.year))", systemImage: cs > l.cs ? "arrow.up.right" : cs < l.cs ? "arrow.down.right" : "arrow.right")
                        .font(.subheadline.weight(.semibold)).foregroundStyle(cs > l.cs ? DS.sev : DS.t2).accessibilityIdentifier("was")
                }
                readBlock(r)
            }
            .padding(DS.Space.l).frame(maxWidth: .infinity, alignment: .leading)
            .background(DS.card, in: RoundedRectangle(cornerRadius: DS.Radius.phone))
            .transition(.scale(scale: 0.94).combined(with: .opacity))
            if r.critical {
                Label("Call Sam, the district engineer, before you leave the site.", systemImage: "exclamationmark.octagon.fill").font(.subheadline.weight(.semibold)).foregroundStyle(DS.sev)
                    .padding(DS.Space.m).frame(maxWidth: .infinity, alignment: .leading).background(DS.sevBg, in: RoundedRectangle(cornerRadius: DS.Radius.phone))
            }
            if !missing.isEmpty {
                (Text("Saved without: ").fontWeight(.semibold) + Text("\(missing.map { $0.label.lowercased() }.joined(separator: ", ")). The report shows it as missing."))
                    .font(.subheadline).foregroundStyle(DS.t2).padding(DS.Space.m).frame(maxWidth: .infinity, alignment: .leading).background(DS.card, in: RoundedRectangle(cornerRadius: DS.Radius.phone))
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("rated")
    }

    @ViewBuilder func bottomBar(_ card: Card, _ shown: CallResult) -> some View {
        if phase == .rated {
            let cs = pick ?? shown.cs
            VStack(spacing: DS.Space.s) {
                if pick != nil && pick != shown.cs { Text("Changed from \(m.word(shown.cs, sid))").font(.footnote).foregroundStyle(DS.t2) }
                HStack(spacing: DS.Space.s) {
                    ForEach(1...4, id: \.self) { k in
                        Button(m.word(k, sid)) { withAnimation(.snappy) { pick = k == shown.cs ? nil : k } }
                            .font(.subheadline.weight(.semibold)).frame(maxWidth: .infinity, minHeight: 44)
                            .foregroundStyle(cs == k ? Color.white : DS.t2)
                            .background(cs == k ? DS.cs(k) : DS.concrete, in: RoundedRectangle(cornerRadius: DS.Radius.phone))
                            .accessibilityAddTraits(cs == k ? .isSelected : []).accessibilityIdentifier("pick-\(k)")
                    }
                }
                .sensoryFeedback(.selection, trigger: pick)
                Button("Save as \(m.word(cs, sid))") { m.save(sid: sid, card: card, note: full, result: shown, run: run, cs: pick); dismiss() }
                    .buttonStyle(PrimaryButtonStyle()).accessibilityIdentifier("save")
            }
        } else if phase == .talk {
            // Hold the mic to talk, let go to rate. A tap starts or stops listening instead.
            HStack(spacing: DS.Space.s) {
                Group {
                    if talk.on {
                        VStack(alignment: .leading, spacing: 1) {
                            if let t0 = talk.started { Text(timerInterval: t0...Date.distantFuture, countsDown: false).monospacedDigit().font(.headline) }
                            Text(pressAt != nil ? "Let go to rate" : "Tap to stop").font(.caption).foregroundStyle(DS.t2)
                        }
                    } else if busy { HStack(spacing: DS.Space.s) { ProgressView(); Text("Rating…").font(.subheadline.weight(.semibold)) } }
                    else if talk.available { VStack(alignment: .leading, spacing: 1) { Text("Hold to talk").font(.subheadline.weight(.semibold)); Text("or tap").font(.caption).foregroundStyle(DS.t2) } }
                    else { VStack(alignment: .leading, spacing: 1) { Text("Type").font(.subheadline.weight(.semibold)); Text("then Rate").font(.caption).foregroundStyle(DS.t2) } }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                // While typing the bar is compact (label and Rate): the keyboard has its own dictation key, and the
                // big mic comes back when the keyboard goes away.
                if !typing { mic(card).transition(.scale.combined(with: .opacity)) }
                Button(busy ? "Rating…" : "Rate") { Task { await rate(card) } }
                    .font(.body.weight(.semibold)).padding(.horizontal, DS.Space.l).frame(height: 44)
                    .foregroundStyle(full.isEmpty ? DS.t3 : .white).background(full.isEmpty ? DS.concrete : DS.navy, in: Capsule())
                    .frame(maxWidth: .infinity, alignment: .trailing)
                    .disabled((full.trimmingCharacters(in: .whitespaces).isEmpty && talk.interim.isEmpty) || busy)
                    .accessibilityIdentifier("rate")
            }
        }
    }

    @ViewBuilder func mic(_ card: Card) -> some View {
        let live = talk.on
        Image(systemName: talk.available ? "mic.fill" : "keyboard").font(.title2.weight(.semibold))
            .frame(width: 72, height: 72).foregroundStyle(.white)
            .background(live ? DS.sev : DS.navy, in: Circle())
            .overlay { if live { PulseRings(color: DS.sev) } }
            .scaleEffect(pressAt != nil ? 1.08 : 1)
            .animation(.easeOut(duration: 0.15), value: pressAt != nil)
            .animation(.easeOut(duration: 0.2), value: live)
            .contentShape(Circle())
            .padding(.top, -DS.Space.l)
            // Infinite duration: "pressing" turns false on release.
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
                    if held >= 0.5 { Task { await rate(card) } }
                    else if pressWasOn && question != nil { Task { await rate(card) } }
                    else if pressWasOn { talk.stop() }
                }
            })
            .accessibilityElement().accessibilityAddTraits(.isButton)
            .accessibilityLabel(talk.available ? (live ? "Stop listening" : "Talk") : "Type")
            .accessibilityHint(talk.available ? "Hold to talk and let go to rate, or tap to start and stop." : "")
            .accessibilityAction { if !talk.available { typing = true } else if talk.on { talk.stop() } else { typing = false; listen() } }
            .accessibilityIdentifier("mic")
    }

    /// What the phone read from the note, as chips, and where the reading ran ("On this phone · 1.2 s"). No model names.
    @ViewBuilder func readBlock(_ r: CallResult) -> some View {
        let measured: [String?] = [("width", "wide"), ("thickness", "left"), ("depth", "deep"), ("diameter", "across")].map { (p: (String, String)) -> String? in
            r.measurements.filter { $0.kind == p.0 }.map(\.value).max().map { "\(fmt($0)) in \(p.1)" }
        }
        let head: [String?] = [m.partName(sid, eid), r.defectName?.replacingOccurrences(of: #"\s*\(.*\)$"#, with: "", options: .regularExpression), quantityChip(r, note: full)]
        let chips = (head + measured + [r.location]).compactMap { $0 }.filter { !$0.isEmpty }
        VStack(alignment: .leading, spacing: DS.Space.s) {
            Flow(spacing: DS.Space.s) {
                ForEach(chips, id: \.self) { c in Text(c).font(.subheadline.weight(.semibold)).foregroundStyle(DS.t1).padding(.horizontal, DS.Space.m).frame(height: 30).background(DS.concrete, in: Capsule()) }
            }
            let p = provenance(run, r)
            Label(p.text, systemImage: p.icon).font(.footnote.weight(.semibold))
                .padding(.horizontal, DS.Space.s).frame(minHeight: 26).foregroundStyle(p.tint).background(p.tint.opacity(0.12), in: Capsule())
                .accessibilityIdentifier("read-by")
            // Code checks the model against the numbers and severity words in the note; when it moved the rating, say so.
            if let why = codeChange(r) {
                Label(why, systemImage: "ruler").font(.footnote).foregroundStyle(DS.t2).fixedSize(horizontal: false, vertical: true).accessibilityIdentifier("code-check")
            }
        }
        .accessibilityElement(children: .combine).accessibilityIdentifier("read")
    }

    /// Who rated it, from the SDK response: the on-device model (with "offline" when there is no signal), the cloud fallback,
    /// a recorded answer, or code alone when no model could answer (declined, unavailable, or the demo build without one).
    func provenance(_ run: RunResult?, _ r: CallResult) -> (text: String, icon: String, tint: Color) {
        let off = m.online ? "" : " · offline"
        guard let run, let i = run.inference else {
            if let e = run?.error, AppModel.isRefusal(e) { return ("Model declined · rated by code", "hand.raised", DS.fair) }
            return ("No model answer · rated by code" + off, "function", DS.fair)
        }
        let t = String(format: "%.1f s", Double(i.latencyMs) / 1000)
        switch i.source {
        case "ON_DEVICE": return (run.schemaValid ? "On-device model · \(t)\(off)" : "On-device model, partial answer · \(t)\(off)", "iphone", DS.link)
        case "IN_CLOUD": return ("Cloud fallback · \(t)", "cloud", DS.steel)
        case "FIXTURE": return ("Recorded answer · replay", "play.rectangle", DS.steel)
        default: return ("Demo build · code stands in for the model", "function", DS.t2)
        }
    }

    /// "Model said Fair · 0.06 in crack makes it Poor". Nil when the model's rating stood.
    func codeChange(_ r: CallResult) -> String? {
        guard let mc = r.modelCs, let cs = r.cs, mc != cs, r.raised || r.lowered else { return nil }
        let why = (r.measured?.why ?? r.cue?.why ?? "").components(separatedBy: " → ")[0]
        let because = why.isEmpty ? "" : " · \(m.plain(why))"
        return r.raised ? "Model said \(m.word(mc, sid)); raised to \(m.word(cs, sid)) by code\(because)"
                        : "Model said \(m.word(mc, sid)); the measurement says \(m.word(cs, sid))\(because). Check it."
    }

    /// The phone rates the part (no signal needed), then asks once, as a chat bubble, for the detail the rating still needs.
    func rate(_ card: Card) async {
        guard !busy else { return }
        talk.stop(); typing = false
        let text = full
        guard !text.trimmingCharacters(in: .whitespaces).isEmpty else { return }
        if !note.trimmingCharacters(in: .whitespaces).isEmpty { withAnimation(.smooth) { said.append(note.trimmingCharacters(in: .whitespaces)); note = "" } }
        busy = true
        let res = await m.run(card, note: text)
        run = res; busy = false; pick = nil
        withAnimation(.spring(response: 0.45, dampingFraction: 0.75)) { rated = res.result }
        let missing = res.result.checklist.filter { $0.id != m.photoItem && !$0.present }
        if !missing.isEmpty && question == nil, let p = m.pack(sid) {
            let first = res.result.primary.flatMap { id in missing.first { $0.id == id } } ?? p.priority.compactMap { id in missing.first { $0.id == id } }.first ?? missing[0]
            // The phone model writes the follow-up question; code falls back to a plain one. Never a photo request.
            let codeAsk = first.key == "defect" ? res.result.ask : nil
            let modelAsk = codeAsk == nil ? m.askOf(res.rawText) : nil
            let q = codeAsk ?? modelAsk ?? fallbackAsk(first.key, m.partName(sid, eid))
            questionByModel = modelAsk != nil
            needKey = first.key
            withAnimation(.smooth) { question = q; phase = .ask }
        } else { withAnimation(.spring(response: 0.45, dampingFraction: 0.75)) { phase = .rated }; ratedTick += 1 }
    }
    func rateFromSaved() async { if let card = m.card(sid, eid) { await rate(card) } }

    func reopen(_ extra: String = "") {
        rated = nil; withAnimation(.smooth) { phase = .talk }
        if !extra.isEmpty { note = extra }
    }

    /// The plain question for a missing detail when the model wrote none.
    func fallbackAsk(_ key: String, _ part: String) -> String {
        let p = part.lowercased()
        return ["defect": "What do you see on the \(p)?", "location": "Where on the \(p) is it?", "quantity": "How much of the \(p) does it cover?",
                "crack_width": "How wide is the widest crack?", "remaining_thickness": "What thickness of steel is left?", "spall_size": "How deep or wide is the spall?",
                "engineer_notified": "Have you told the district engineer?"][key] ?? "Can you add the \(key.replacingOccurrences(of: "_", with: " "))?"
    }
}

/// Live waveform: bars that follow the microphone level.
struct Waveform: View {
    let level: Double
    var body: some View {
        TimelineView(.animation) { tl in
            let t = tl.date.timeIntervalSinceReferenceDate
            HStack(spacing: DS.Space.xs) {
                ForEach(0..<22, id: \.self) { i in
                    let wobble = (sin(t * 7 + Double(i) * 0.7) + 1) / 2
                    Capsule().fill(.white.opacity(0.9)).frame(width: 3, height: max(3, 26 * (0.15 + 0.85 * level * (0.4 + 0.6 * wobble))))
                }
            }
        }
        .accessibilityHidden(true)
    }
}
/// Rings that spread from the mic while it listens.
struct PulseRings: View {
    let color: Color
    @State private var go = false
    var body: some View {
        ZStack { ForEach(0..<2, id: \.self) { i in Circle().stroke(color.opacity(0.5), lineWidth: 2).scaleEffect(go ? 1.6 : 1).opacity(go ? 0 : 1)
            .animation(.easeOut(duration: 1.4).repeatForever(autoreverses: false).delay(Double(i) * 0.7), value: go) } }
            .onAppear { go = true }.allowsHitTesting(false)
    }
}
struct TintedIcon: LabelStyle {
    let tint: Color
    func makeBody(configuration: Configuration) -> some View { HStack(spacing: DS.Space.s) { configuration.icon.foregroundStyle(tint); configuration.title } }
}

// MARK: Report (what the one visit call wrote)
struct ReportView: View {
    @EnvironmentObject var m: AppModel
    let sid: String
    var body: some View {
        let b = m.state.bridge(sid)
        ScrollView {
            VStack(alignment: .leading, spacing: DS.Space.m) {
                Text(sid).font(.subheadline).foregroundStyle(DS.t2)
                stateBanner()
                if let rep = m.report(sid) {
                    Label(ledger(sid), systemImage: "iphone").font(.footnote.monospacedDigit()).foregroundStyle(DS.t2).accessibilityIdentifier("ledger")
                    CloudCard(title: cardTitle, systemImage: m.reportState(sid) == .code || !isCloud ? "function" : "cloud") {
                        let moved = rep.changes.filter { $0.dir != "SAME" }
                        ForEach(moved, id: \.elementId) { c in Label(m.plain(c.text), systemImage: c.dir == "WORSE" ? "arrow.up.right" : "arrow.down.right").font(.subheadline).foregroundStyle(DS.t1).labelStyle(TintedIcon(tint: c.dir == "WORSE" ? DS.poor : DS.good)) }
                        ForEach(rep.links, id: \.text) { Label(m.plain($0.text), systemImage: "link").font(.subheadline).foregroundStyle(DS.t1).labelStyle(TintedIcon(tint: DS.steel)) }
                        if moved.isEmpty && rep.links.isEmpty { Text("No change since last time.").font(.subheadline).foregroundStyle(DS.t1) }
                    }
                    if !rep.repairs.isEmpty {
                        Panel {
                            Label("Repairs, most urgent first", systemImage: "wrench.and.screwdriver").font(.footnote.weight(.semibold)).foregroundStyle(DS.t2)
                            ForEach(Array(rep.repairs.enumerated()), id: \.offset) { i, x in
                                HStack(alignment: .firstTextBaseline, spacing: DS.Space.s) {
                                    Text("\(i + 1)").font(.subheadline.weight(.semibold)).monospacedDigit().frame(width: 24, height: 24).background(DS.concrete, in: RoundedRectangle(cornerRadius: DS.Radius.card))
                                    Text(m.plain(x.action)).font(.subheadline).foregroundStyle(DS.t1)
                                    Spacer(minLength: 6)
                                    WhenTag(when: x.when)
                                }
                            }
                        }
                    }
                } else {
                    ContentUnavailableView(m.online ? "Writing the report" : "Waiting for signal", systemImage: m.online ? "icloud.and.arrow.up" : "icloud.slash",
                                           description: Text(m.online ? "One cloud call checks the visit." : "It sends on its own when signal returns."))
                }
                if m.report(sid) != nil { Label("Sam, the district engineer, signs it off on the web.", systemImage: "signature").font(.footnote).foregroundStyle(DS.t2) }
            }
            .padding(.horizontal, DS.Space.l).padding(.bottom, DS.Space.xl)
            .accessibilityElement(children: .contain).accessibilityIdentifier("phone-report")
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle(b?.name ?? sid)
        .navigationBarTitleDisplayMode(.large)
        .toolbar { ToolbarItem(placement: .topBarTrailing) { ShareLink(item: shareText(sid)) { Image(systemName: "square.and.arrow.up") } } }
    }
    var isCloud: Bool { if case .cloud = m.reportState(sid) { return true }; return false }
    var cardTitle: String {
        if case .cloud(let name) = m.reportState(sid) { return "Checked by \(name)" }
        return "Checked against past inspections · code"
    }
    /// What happened to the cloud check, when it didn't simply work: disagreed, declined, unreadable, failed, or the demo build.
    @ViewBuilder func stateBanner() -> some View {
        let st = m.reportState(sid)
        let note = m.state.visit(sid)?.reportNote
        switch st {
        case .disagreed: Banner(text: "The cloud disagreed with your ratings, so its report was not used. Your ratings stand." + (note.map { " \($0)." } ?? ""), icon: "exclamationmark.icloud.fill", tint: DS.fair).accessibilityIdentifier("report-state")
        case .declined: Banner(text: (note ?? "The cloud declined.") + " The report below is worked out in code.", icon: "xmark.icloud", tint: DS.fair).accessibilityIdentifier("report-state")
        case .unreadable: Banner(text: (note ?? "The cloud answer could not be read.") + " The report below is worked out in code.", icon: "xmark.icloud", tint: DS.fair).accessibilityIdentifier("report-state")
        case .failed(let why): Banner(text: "Cloud check failed, retrying: \(why)", icon: "exclamationmark.icloud", tint: DS.poor).accessibilityIdentifier("report-state")
        case .code: Banner(text: "Demo build: no cloud model, so the report is worked out in code on this phone.", icon: "function", tint: DS.steel).accessibilityIdentifier("report-state")
        default: EmptyView()
        }
    }
    func shareText(_ sid: String) -> String {
        guard let rep = m.report(sid), let b = m.state.bridge(sid) else { return sid }
        return ([b.name + " (\(sid))"] + rep.changes.filter { $0.dir != "SAME" }.map(\.text) + rep.repairs.enumerated().map { "\($0.offset + 1). \($0.element.action)" }).joined(separator: "\n")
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
        if by?.hasPrefix("code") == true { parts.append("report worked out in code") }
        return parts.joined(separator: " · ")
    }
}
