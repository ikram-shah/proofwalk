import ElementCore
import SwiftUI

// MARK: Today: the work list first. One progress line, one Next button, then the route.
struct TodayView: View {
    @EnvironmentObject var m: AppModel
    @EnvironmentObject var nav: Nav
    var body: some View {
        let route = m.state.route
        let total = route.reduce(0) { $0 + $1.elements.count }
        let done = route.reduce(0) { $0 + (m.state.visit($1.id) != nil ? $1.elements.count : m.state.latestCalls($1.id).count) }
        let finished = route.filter { m.state.visit($0.id) != nil }.count
        ScrollView {
            VStack(alignment: .leading, spacing: DS.Space.m) {
                if !m.ready {
                    ForEach(0..<4, id: \.self) { _ in RoundedRectangle(cornerRadius: DS.Radius.phone).fill(DS.card).frame(height: 96) }
                        .redacted(reason: .placeholder).accessibilityLabel("Loading today's route")
                } else if route.isEmpty {
                    ContentUnavailableView("No bridges today", systemImage: "calendar", description: Text("Your route shows here once it's scheduled."))
                } else {
                    VStack(alignment: .leading, spacing: DS.Space.s) {
                        HStack(alignment: .firstTextBaseline) {
                            Text("\(finished) of \(route.count) bridges").font(.headline).foregroundStyle(DS.t1)
                            Spacer()
                            Text("\(done) of \(total) parts").font(.subheadline.monospacedDigit()).foregroundStyle(DS.t2).contentTransition(.numericText())
                        }
                        ProgressView(value: Double(done), total: Double(max(total, 1))).tint(finished == route.count ? DS.good : DS.navy)
                            .accessibilityLabel("\(done) of \(total) parts rated")
                    }
                    .padding(.horizontal, DS.Space.xs).accessibilityElement(children: .combine).accessibilityIdentifier("progress")
                    NextButton()
                    ForEach(route) { b in BridgeCard(b: b) }
                }
                if let msg = m.message { Banner(text: msg, icon: "exclamationmark.triangle.fill", tint: DS.fair).padding(.top, DS.Space.xs) }
            }
            .padding(.horizontal, DS.Space.l).padding(.top, DS.Space.xs).padding(.bottom, DS.Space.xl)
        }
        .background(Color(.systemGroupedBackground))
        .refreshable { await m.sync() }
        .navigationTitle("Today")
        .toolbarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem(placement: .principal) { Color.clear.frame(width: 1, height: 1).accessibilityHidden(true) } }
        .brandToolbar()
    }
}

/// The one Next control: talk about the next unrated part on today's route.
struct NextButton: View {
    @EnvironmentObject var m: AppModel
    @EnvironmentObject var nav: Nav
    var body: some View {
        let next = m.nextPart
        Button { if let n = next { nav.openPart(n.0, n.1) } } label: {
            HStack(spacing: DS.Space.s) {
                Image(systemName: next == nil ? "checkmark" : "mic.fill").font(.body.weight(.bold))
                if let n = next {
                    Text("Next: ").fontWeight(.bold) + Text("\(m.partName(n.0, n.1)) · \(m.shortName(n.0))").fontWeight(.semibold)
                } else { Text("Route done").fontWeight(.bold) }
            }
            .font(.body).lineLimit(1).minimumScaleFactor(0.8)
            .frame(maxWidth: .infinity, minHeight: DS.tap).padding(.horizontal, DS.Space.m)
            .foregroundStyle(next == nil ? DS.good : DS.hvInk)
            .background(next == nil ? DS.goodBg : DS.hv, in: RoundedRectangle(cornerRadius: DS.Radius.phone))
        }
        .disabled(next == nil)
        .accessibilityIdentifier("next-part")
    }
}

struct BridgeCard: View {
    @EnvironmentObject var m: AppModel
    let b: BridgeRec
    var body: some View {
        let calls = m.state.latestCalls(b.id); let v = m.state.visit(b.id)
        let last = m.state.history.filter { $0.structureId == b.id }.map(\.year).max()
        NavigationLink(value: Dest.bridge(b.id)) {
            VStack(alignment: .leading, spacing: DS.Space.s) {
                HStack(alignment: .firstTextBaseline) {
                    Text(b.name).font(.headline).foregroundStyle(DS.t1).multilineTextAlignment(.leading)
                    Spacer(minLength: 8)
                    Image(systemName: "chevron.right").font(.footnote.weight(.bold)).foregroundStyle(DS.t3)
                }
                PartStrip(sid: b.id)
                if v != nil { ReportStateLabel(state: m.reportState(b.id)).font(.footnote) }
                else {
                    Text("\(b.id) · \(calls.count) of \(b.elements.count) rated" + (last.map { " · last \(String($0))" } ?? ""))
                        .font(.footnote).foregroundStyle(DS.t2)
                }
            }
            .padding(DS.Space.l).background(DS.card, in: RoundedRectangle(cornerRadius: DS.Radius.phone))
            .contentShape(RoundedRectangle(cornerRadius: DS.Radius.phone))
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("bridge-\(b.id)")
    }
}

/// One segment per part: today's rating in full colour; a part not rated yet shows last time's condition, faint.
struct PartStrip: View {
    @EnvironmentObject var m: AppModel
    let sid: String
    var body: some View {
        let b = m.state.bridge(sid); let calls = m.state.latestCalls(sid)
        HStack(spacing: DS.Space.xs) {
            ForEach(b?.elements ?? [], id: \.id) { e in
                if let cs = calls.first(where: { $0.elementId == e.id })?.cs { Capsule().fill(DS.cs(cs)).frame(height: 6) }
                else if let l = m.pastCycles(sid, e.id).last { Capsule().fill(DS.cs(l.cs).opacity(0.28)).frame(height: 6) }
                else { Capsule().fill(DS.track).frame(height: 6) }
            }
        }
        .accessibilityHidden(true)
    }
}

/// Where a finished visit's cloud check stands: waiting, checking, checked, disagreed, declined, failed. Same words everywhere.
struct ReportStateLabel: View {
    let state: AppModel.ReportState
    var body: some View {
        let (text, icon, tint) = ReportStateLabel.parts(state)
        HStack(spacing: DS.Space.s) {
            if state == .checking { ProgressView().controlSize(.mini) } else { Image(systemName: icon) }
            Text(text)
        }
        .fontWeight(.semibold).foregroundStyle(tint)
        .accessibilityElement(children: .combine)
    }
    static func parts(_ s: AppModel.ReportState) -> (String, String, Color) {
        switch s {
        case .notDone: return ("Not finished", "circle.dashed", DS.t2)
        case .waiting: return ("Saved · sends with signal", "iphone", DS.fair)
        case .checking: return ("Checking in the cloud…", "icloud", DS.steel)
        case .failed: return ("Cloud check failed · retrying", "exclamationmark.icloud", DS.poor)
        case .cloud: return ("Report ready · cloud checked", "checkmark.icloud.fill", DS.good)
        case .disagreed: return ("Cloud disagreed · your ratings stand", "exclamationmark.icloud.fill", DS.fair)
        case .declined: return ("Cloud declined · report by code", "xmark.icloud", DS.fair)
        case .unreadable: return ("Cloud answer unreadable · report by code", "xmark.icloud", DS.fair)
        case .code: return ("Report ready · demo, written by code", "checkmark.circle.fill", DS.good)
        }
    }
}

/// A one-line notice: errors, offline, what happened.
struct Banner: View {
    let text: String
    let icon: String
    let tint: Color
    var body: some View {
        Label { Text(text).foregroundStyle(DS.t1) } icon: { Image(systemName: icon).foregroundStyle(tint) }
            .font(.footnote).padding(DS.Space.m).frame(maxWidth: .infinity, alignment: .leading)
            .background(tint.opacity(0.12), in: RoundedRectangle(cornerRadius: DS.Radius.phone))
    }
}

// MARK: Bridges: the district list. No map on the inspector's phone: the route is already ordered, map tiles don't load
// under a deck with no signal, and the one field job a map does (getting there) is the Directions button on each bridge.
struct BridgesView: View {
    @EnvironmentObject var m: AppModel
    @State private var q = ""
    @FocusState private var searchFocus: Bool
    var body: some View {
        let list = m.state.bridges.filter { q.isEmpty || ($0.name + $0.id + $0.owner).localizedCaseInsensitiveContains(q) }
        List {
            if !m.ready { Section { ForEach(0..<6, id: \.self) { _ in Text("Bridge name over a creek").redacted(reason: .placeholder) } } }
            else if list.isEmpty { ContentUnavailableView.search(text: q) }
            else {
                Section(q.isEmpty ? "District 4 · \(list.count) bridges" : "\(list.count) found") {
                    ForEach(list) { b in
                        let w = m.worst(b.id)
                        NavigationLink(value: Dest.bridge(b.id)) {
                            HStack(spacing: DS.Space.m) {
                                Image(systemName: "road.lanes").font(.subheadline.weight(.semibold)).frame(width: 28, height: 28)
                                    .foregroundStyle(DS.cs(w)).background(DS.cs(w).opacity(0.14), in: RoundedRectangle(cornerRadius: DS.Radius.card))
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(b.name).font(.body.weight(.semibold))
                                    Text("\(b.id) · \(m.word(w, b.id))" + (b.status == "today" ? " · today" : "")).font(.subheadline).foregroundStyle(DS.t2)
                                }
                            }
                        }
                        .accessibilityIdentifier("list-\(b.id)")
                    }
                }
            }
        }
        .listStyle(.insetGrouped)
        .searchable(text: $q, prompt: "Road or structure number")
        .searchFocused($searchFocus)
        // Search puts the keyboard away and keeps the results; scrolling the list does the same.
        .onSubmit(of: .search) { searchFocus = false }
        .scrollDismissesKeyboard(.immediately)
        .navigationTitle("Bridges")
        .navigationBarTitleDisplayMode(.inline)
        .brandToolbar()
    }
}

// MARK: Sync: what waits on the phone and what has gone out. Sends on its own when signal returns.
struct SyncView: View {
    @EnvironmentObject var m: AppModel
    var body: some View {
        let mine = m.state.visits.sorted { $0.doneAt > $1.doneAt }
        let waiting = mine.filter { $0.reportJSON == nil }; let sent = mine.filter { $0.reportJSON != nil }
        let loose = m.state.calls.filter { c in !mine.contains { $0.structureId == c.structureId } }.count
        List {
            Section {
                HStack(spacing: DS.Space.m) {
                    Image(systemName: m.online ? "wifi" : "antenna.radiowaves.left.and.right.slash").font(.body).frame(width: 28, height: 28)
                        .foregroundStyle(m.online ? DS.good : DS.t1).background(m.online ? DS.goodBg : DS.concrete, in: RoundedRectangle(cornerRadius: DS.Radius.control))
                    VStack(alignment: .leading, spacing: 2) {
                        Text(m.online ? "Online" : "Offline · on-device").font(.headline)
                        Text(m.online ? (waiting.isEmpty ? "All sent" + (m.lastSync.map { " · \($0.formatted(date: .omitted, time: .shortened))" } ?? "") : "Sending") : "Ratings keep working. Visits send later.")
                            .font(.subheadline).foregroundStyle(DS.t2)
                    }
                    Spacer()
                    if m.online && !waiting.isEmpty {
                        Button("Retry") { Task { await m.sync() } }.buttonStyle(.borderedProminent).tint(DS.navy).disabled(m.syncing).frame(minHeight: 44)
                    }
                }
                .accessibilityElement(children: .combine).accessibilityIdentifier("sync-status")
            }
            Section("On this phone") {
                if waiting.isEmpty && loose == 0 { Label("Nothing waiting", systemImage: "checkmark.circle").foregroundStyle(DS.t2) }
                ForEach(waiting, id: \.structureId) { v in
                    VStack(alignment: .leading, spacing: DS.Space.xs) {
                        Text(m.state.bridge(v.structureId)?.name ?? v.structureId).font(.body.weight(.semibold)).foregroundStyle(DS.t1)
                        ReportStateLabel(state: m.reportState(v.structureId)).font(.subheadline)
                        if case .failed(let why) = m.reportState(v.structureId) { Text(why).font(.footnote).foregroundStyle(DS.t2).lineLimit(2) }
                    }
                    .padding(.vertical, 2).accessibilityElement(children: .combine).accessibilityIdentifier("sent-\(v.structureId)")
                }
                if loose > 0 {
                    Label("\(loose) rating\(loose == 1 ? "" : "s") on an open bridge", systemImage: "pencil.and.list.clipboard").foregroundStyle(DS.t2)
                }
            }
            Section("Sent") {
                if sent.isEmpty { Text("Finished bridges show here.").foregroundStyle(DS.t2) }
                ForEach(sent, id: \.structureId) { v in
                    NavigationLink(value: Dest.report(v.structureId)) {
                        VStack(alignment: .leading, spacing: DS.Space.xs) {
                            Text(m.state.bridge(v.structureId)?.name ?? v.structureId).font(.body.weight(.semibold)).foregroundStyle(DS.t1)
                            ReportStateLabel(state: m.reportState(v.structureId)).font(.subheadline)
                        }
                        .padding(.vertical, 2)
                    }
                    .accessibilityElement(children: .combine).accessibilityIdentifier("sent-\(v.structureId)")
                }
            }
        }
        .listStyle(.insetGrouped)
        .refreshable { await m.sync() }
        .navigationTitle("Sync")
        .navigationBarTitleDisplayMode(.inline)
        .brandToolbar()
    }
}

// MARK: Settings: profile, where things run, demo controls, about.
struct SettingsView: View {
    @EnvironmentObject var m: AppModel
    @EnvironmentObject var job: EvalJob
    @StateObject private var talk = Talk()
    @AppStorage("appearance") private var appearance = Appearance.system.rawValue
    @AppStorage("signedIn") private var signedIn = true
    @State private var confirmReset = false
    @State private var confirmOut = false
    var body: some View {
        List {
            Section {
                HStack(spacing: DS.Space.m) {
                    Text("AO").font(.title3.weight(.semibold)).frame(width: 56, height: 56).background(DS.hv, in: Circle()).foregroundStyle(DS.hvInk)
                    VStack(alignment: .leading, spacing: 2) { Text("Alex Ortiz").font(.title3.weight(.semibold)); Text("Field inspector · District 4").font(.subheadline).foregroundStyle(DS.t2) }
                }
                .padding(.vertical, DS.Space.xs)
            }
            Section {
                LabeledContent { Text(OnDevice.status.text).foregroundStyle(OnDevice.status.ready ? DS.good : DS.t2).fontWeight(.semibold) } label: { Label("On-device model", systemImage: "iphone.gen3") }
                LabeledContent { Text(talk.status.text).foregroundStyle(talk.status.ok ? DS.good : DS.t2).fontWeight(.semibold).multilineTextAlignment(.trailing) } label: { Label("Speech", systemImage: "waveform") }
                LabeledContent { Text(m.live ? m.modelName(m.liveConfig?.routine ?? m.spec.rcDefaults["model_routine"]?.str ?? "") : "Code (demo build)") } label: { Label("Visit report", systemImage: "icloud") }
                NavigationLink { EvalView() } label: {
                    LabeledContent {
                        if job.running { ProgressView(value: job.progress).frame(width: 80) } else { Text(job.summaryShort) }
                    } label: { Label("On-device check", systemImage: "gauge.with.dots.needle.67percent") }
                }
                .accessibilityIdentifier("eval")
            } header: { Text("Where it runs") } footer: { Text("Parts are rated on this phone, with or without signal. One cloud call per finished bridge writes the report.") }
            Section {
                Toggle(isOn: $m.simulateOffline) { Label("Pretend no signal", systemImage: "antenna.radiowaves.left.and.right.slash") }
                    .tint(DS.navy).accessibilityIdentifier("simulate-offline")
                Button(role: .destructive) { confirmReset = true } label: { Label("Start the demo again", systemImage: "arrow.counterclockwise") }
            } header: { Text("Demo") } footer: { Text("Sample bridges and ratings at real San Jose place names. \(m.districtSource).") }
            Section("Preferences") {
                Picker(selection: $appearance) { ForEach(Appearance.allCases) { Text($0.label).tag($0.rawValue) } } label: { Label("Appearance", systemImage: "circle.lefthalf.filled") }
            }
            Section {
                LabeledContent { Text("\(Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0") (\(Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "1"))") } label: { Label("Version", systemImage: "info.circle") }
                Link(destination: URL(string: "https://proofwalk.web.app/eval")!) { Label("How it works", systemImage: "doc.text") }
                Button { confirmOut = true } label: { Label("Sign out", systemImage: "rectangle.portrait.and.arrow.right") }
            } header: { Text("About") } footer: { Text(Legal.disclaimer).accessibilityIdentifier("disclaimer") }
        }
        .listStyle(.insetGrouped)
        .navigationTitle("Settings")
        .navigationBarTitleDisplayMode(.inline)
        .brandToolbar()
        .confirmationDialog("Start the demo again?", isPresented: $confirmReset, titleVisibility: .visible) { Button("Start again", role: .destructive) { m.resetDemo() } } message: { Text("Removes this phone's ratings and restarts today's route.") }
        .confirmationDialog("Sign out?", isPresented: $confirmOut, titleVisibility: .visible) { Button("Sign out", role: .destructive) { withAnimation { signedIn = false } } } message: { Text("Ratings saved on this phone stay here.") }
    }
}
