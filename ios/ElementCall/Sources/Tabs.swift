import ElementCore
import MapKit
import SwiftUI

// MARK: Today: the route, the next part, and where each bridge stands.
struct TodayView: View {
    @EnvironmentObject var m: AppModel
    let talkNext: () -> Void
    var body: some View {
        let route = m.state.route
        let total = route.reduce(0) { $0 + $1.elements.count }
        let done = route.reduce(0) { $0 + (m.state.visit($1.id) != nil ? $1.elements.count : m.state.latestCalls($1.id).count) }
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                Text(Date.now.formatted(.dateTime.weekday(.wide).month(.wide).day())).font(.subheadline).foregroundStyle(DS.t2).padding(.top, -6)
                hero(route: route, done: done, total: total)
                HStack { Text("ROUTE").font(.footnote.weight(.semibold)).foregroundStyle(DS.t2); Spacer()
                    Text("\(route.filter { m.state.visit($0.id) != nil }.count) of \(route.count) done").font(.footnote).foregroundStyle(DS.t2) }
                    .padding(.top, 10).padding(.horizontal, 4)
                if route.isEmpty {
                    ContentUnavailableView("No bridges today", systemImage: "calendar", description: Text("Your route shows here when the district schedules it."))
                }
                ForEach(route) { b in BridgeCard(b: b) }
                if let msg = m.message { Text(msg).font(.footnote).foregroundStyle(DS.t2).padding(.top, 8) }
            }
            .padding(.horizontal, 16).padding(.bottom, 24)
        }
        .background(Color(.systemGroupedBackground))
        .refreshable { await m.sync() }
        .navigationTitle("Today")
        .navigationBarTitleDisplayMode(.large)
        .brandToolbar()
    }
    func hero(route: [BridgeRec], done: Int, total: Int) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("TODAY'S ROUTE").font(.caption.weight(.bold)).tracking(0.8).foregroundStyle(.white.opacity(0.7))
            Text("\(route.count) bridges · \(done) of \(total) parts").font(.title2.weight(.heavy)).foregroundStyle(.white).contentTransition(.numericText())
            HStack(spacing: 4) { ForEach(route) { b in Capsule().fill(m.state.visit(b.id) != nil ? DS.hv : .white.opacity(0.22)).frame(height: 6) } }.padding(.top, 8)
            Button(action: talkNext) {
                Label(m.nextPart.map { "Next: \(m.partName($0.0, $0.1)), \(m.state.bridge($0.0)?.name.components(separatedBy: " over ").first ?? "")" } ?? "Route done", systemImage: m.nextPart == nil ? "checkmark" : "mic.fill")
                    .font(.body.weight(.bold)).frame(maxWidth: .infinity, minHeight: 50).foregroundStyle(DS.hvInk).background(DS.hv, in: RoundedRectangle(cornerRadius: 14))
            }
            .disabled(m.nextPart == nil).padding(.top, 10).accessibilityIdentifier("next-part")
        }
        .padding(18)
        .background {
            ZStack(alignment: .bottomTrailing) {
                RoundedRectangle(cornerRadius: 22).fill(Color("BrandNavy"))
                Image(systemName: "road.lanes").font(.system(size: 120)).foregroundStyle(.white.opacity(0.05)).offset(x: 20, y: 30).clipped()
            }
            .clipShape(RoundedRectangle(cornerRadius: 22))
        }
        .accessibilityElement(children: .contain)
    }
}

struct BridgeCard: View {
    @EnvironmentObject var m: AppModel
    let b: BridgeRec
    var body: some View {
        let calls = m.state.latestCalls(b.id); let v = m.state.visit(b.id)
        let last = m.state.history.filter { $0.structureId == b.id }.map(\.year).max()
        NavigationLink(value: Dest.bridge(b.id)) {
            VStack(alignment: .leading, spacing: 10) {
                HStack { Text(b.name).font(.headline).foregroundStyle(DS.t1).multilineTextAlignment(.leading); Spacer(); Image(systemName: "chevron.right").font(.footnote.weight(.bold)).foregroundStyle(DS.t3) }
                HStack(spacing: 3) { ForEach(b.elements, id: \.id) { e in Capsule().fill(DS.cs(calls.first { $0.elementId == e.id }?.cs)).frame(height: 6) } }
                Group {
                    if let v { Label(v.reportJSON != nil ? "Sent · report ready" : "Saved on this phone, sends when signal returns", systemImage: v.reportJSON != nil ? "checkmark.circle.fill" : "iphone")
                        .foregroundStyle(v.reportJSON != nil ? DS.good : DS.fair).fontWeight(.semibold) }
                    else { Text("\(b.id) · \(calls.count) of \(b.elements.count) rated" + (last.map { " · last \(String($0))" } ?? "")).foregroundStyle(DS.t2) }
                }
                .font(.footnote)
            }
            .padding(16).background(DS.card, in: RoundedRectangle(cornerRadius: 18))
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("bridge-\(b.id)")
        .contextMenu {
            if v == nil && !calls.isEmpty { Button { m.finishVisit(b.id) } label: { Label("Done with this bridge", systemImage: "checkmark") } }
            Text("\(b.id) · \(b.owner)")
        }
    }
}

// MARK: Bridges: the district as a list or a map, each with its condition at a glance.
struct BridgesView: View {
    @EnvironmentObject var m: AppModel
    @State private var q = ""
    @State private var showMap = false
    var body: some View {
        let list = m.state.bridges.filter { q.isEmpty || ($0.name + $0.id).localizedCaseInsensitiveContains(q) }
        Group {
            if showMap {
                Map {
                    ForEach(list.filter { bridgePoints[$0.id] != nil }) { b in
                        Annotation(b.name, coordinate: bridgePoints[b.id]!) {
                            NavigationLink(value: Dest.bridge(b.id)) {
                                Circle().fill(DS.cs(m.worst(b.id))).frame(width: b.status == "today" ? 18 : 13).overlay(Circle().stroke(.white, lineWidth: 2)).shadow(radius: 2)
                            }
                        }
                    }
                }
                .mapStyle(.standard(pointsOfInterest: .excludingAll))
                .safeAreaInset(edge: .bottom) { legend.padding(.bottom, 8) }
            } else {
                List {
                    if list.isEmpty { ContentUnavailableView.search(text: q) }
                    Section(q.isEmpty ? "District 4 · \(list.count) bridges" : "\(list.count) found") {
                        ForEach(list) { b in
                            let w = m.worst(b.id)
                            NavigationLink(value: Dest.bridge(b.id)) {
                                HStack(spacing: 12) {
                                    Image(systemName: "road.lanes").font(.body.weight(.semibold)).frame(width: 34, height: 34).foregroundStyle(DS.cs(w)).background(DS.cs(w).opacity(0.14), in: RoundedRectangle(cornerRadius: 9))
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(b.name).font(.body.weight(.semibold))
                                        Text("\(b.id) · \(m.word(w, b.id))" + (b.status == "today" ? " · on today's route" : "")).font(.subheadline).foregroundStyle(DS.t2)
                                    }
                                }
                            }
                        }
                    }
                }
                .listStyle(.insetGrouped)
            }
        }
        .searchable(text: $q, prompt: "Road or structure number")
        .navigationTitle("Bridges")
        .navigationBarTitleDisplayMode(.large)
        .brandToolbar()
        .safeAreaInset(edge: .top) { Picker("View", selection: $showMap) { Text("List").tag(false); Text("Map").tag(true) }.pickerStyle(.segmented).padding(.horizontal, 16).padding(.bottom, 6).background(.bar) }
    }
    var legend: some View {
        HStack(spacing: 12) { ForEach(1...4, id: \.self) { k in HStack(spacing: 5) { Circle().fill(DS.cs(k)).frame(width: 9); Text(m.word(k, m.state.bridges.first?.id ?? "")) } } }
            .font(.caption.weight(.semibold)).padding(.horizontal, 14).padding(.vertical, 8).background(.regularMaterial, in: Capsule())
    }
}

// MARK: Sync: what is saved on the phone and what has been sent. Sends on its own when signal returns.
struct SyncView: View {
    @EnvironmentObject var m: AppModel
    var body: some View {
        let mine = m.state.visits.sorted { $0.doneAt > $1.doneAt }
        let waiting = mine.filter { $0.reportJSON == nil }; let sent = mine.filter { $0.reportJSON != nil }
        let loose = m.state.calls.filter { c in !mine.contains { $0.structureId == c.structureId } }.count
        List {
            Section {
                HStack(spacing: 12) {
                    Image(systemName: m.online ? "wifi" : "antenna.radiowaves.left.and.right.slash").font(.title3).frame(width: 36, height: 36)
                        .foregroundStyle(m.online ? DS.good : DS.t2).background(m.online ? DS.goodBg : DS.concrete, in: RoundedRectangle(cornerRadius: 10))
                    VStack(alignment: .leading, spacing: 2) {
                        Text(m.online ? "Online" : "No signal").font(.headline)
                        Text(m.online ? (waiting.isEmpty ? "Everything is sent" + (m.lastSync.map { " · \($0.formatted(date: .omitted, time: .shortened))" } ?? "") : "Sending what's waiting") : "Visits wait here and send on their own").font(.subheadline).foregroundStyle(DS.t2)
                    }
                    Spacer()
                    if m.online && !waiting.isEmpty { Button("Send now") { Task { await m.sync() } }.buttonStyle(.borderedProminent).tint(DS.navy).disabled(m.syncing) }
                }
            }
            Section("On this phone") {
                if waiting.isEmpty && loose == 0 { Label("Nothing waiting", systemImage: "checkmark.circle").foregroundStyle(DS.t2) }
                ForEach(waiting, id: \.structureId) { v in
                    row(m.state.bridge(v.structureId)?.name ?? v.structureId, "\(m.state.latestCalls(v.structureId).count) ratings · " + (m.online ? "Sending…" : "Waiting for signal"), m.online ? "arrow.triangle.2.circlepath" : "iphone", DS.fair)
                        .accessibilityIdentifier("sent-\(v.structureId)")
                }
                if loose > 0 { row("\(loose) rating\(loose == 1 ? "" : "s") in progress", "Sends with the visit when you finish the bridge", "pencil.and.list.clipboard", DS.t3) }
            }
            Section("Sent") {
                if sent.isEmpty { ContentUnavailableView("Nothing sent yet", systemImage: "paperplane", description: Text("Finish a bridge and its report shows here.")).listRowBackground(Color.clear) }
                ForEach(sent, id: \.structureId) { v in
                    NavigationLink(value: Dest.report(v.structureId)) { row(m.state.bridge(v.structureId)?.name ?? v.structureId, "Sent. Tap to see the report.", "checkmark.circle.fill", DS.good) }
                        .accessibilityIdentifier("sent-\(v.structureId)")
                }
            }
        }
        .listStyle(.insetGrouped)
        .refreshable { await m.sync() }
        .navigationTitle("Sync")
        .navigationBarTitleDisplayMode(.large)
        .brandToolbar()
    }
    func row(_ name: String, _ sub: String, _ icon: String, _ tint: Color) -> some View {
        HStack(spacing: 12) {
            Image(systemName: icon).foregroundStyle(tint).font(.title3).frame(width: 28)
            VStack(alignment: .leading, spacing: 2) { Text(name).font(.body.weight(.semibold)).foregroundStyle(DS.t1); Text(sub).font(.subheadline).foregroundStyle(DS.t2) }
        }
        .padding(.vertical, 2).accessibilityElement(children: .combine)
    }
}

// MARK: Settings: profile, on-device model, the on-device check, preferences, about.
struct SettingsView: View {
    @EnvironmentObject var m: AppModel
    @EnvironmentObject var job: EvalJob
    @AppStorage("appearance") private var appearance = Appearance.system.rawValue
    @AppStorage("units") private var units = "us"
    @AppStorage("signedIn") private var signedIn = true
    @State private var confirmReset = false
    @State private var confirmOut = false
    var body: some View {
        List {
            Section {
                HStack(spacing: 14) {
                    Text("SO").font(.title3.weight(.bold)).frame(width: 56, height: 56).background(DS.hv, in: Circle()).foregroundStyle(DS.hvInk)
                    VStack(alignment: .leading, spacing: 2) { Text("Sam Ortiz").font(.title3.weight(.semibold)); Text("Bridge inspector · District 4 · San Jose").font(.subheadline).foregroundStyle(DS.t2) }
                }
                .padding(.vertical, 4)
            }
            Section {
                LabeledContent { Text(OnDevice.status.text).foregroundStyle(OnDevice.status.ready ? DS.good : DS.t2).fontWeight(.semibold) } label: { Label("Model", systemImage: "iphone.gen3") }
                LabeledContent { Text("On this phone first") } label: { Label("Ratings run", systemImage: "lock.shield") }
                NavigationLink { EvalView() } label: {
                    LabeledContent {
                        if job.running { ProgressView(value: job.progress).frame(width: 80) } else { Text(job.summaryShort) }
                    } label: { Label("On-device check", systemImage: "gauge.with.dots.needle.67percent") }
                }
                .accessibilityIdentifier("eval")
            } header: { Text("On-device model") } footer: { Text("Rates every note with no signal. The check runs a set of notes through it and keeps going in the background.") }
            Section("Preferences") {
                Picker(selection: $appearance) { ForEach(Appearance.allCases) { Text($0.label).tag($0.rawValue) } } label: { Label("Appearance", systemImage: "circle.lefthalf.filled") }
                Picker(selection: $units) { Text("US (in, ft)").tag("us"); Text("Metric").tag("metric") } label: { Label("Units", systemImage: "ruler") }
            }
            Section {
                LabeledContent { Text(m.live ? "Live" : "Demo") } label: { Label("District data", systemImage: "externaldrive") }
                Button(role: .destructive) { confirmReset = true } label: { Label("Start the demo again", systemImage: "arrow.counterclockwise") }
            } header: { Text("Data") } footer: { Text(m.districtSource) }
            Section("About") {
                LabeledContent { Text("\(Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0") (\(Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "1"))") } label: { Label("Version", systemImage: "info.circle") }
                Link(destination: URL(string: "https://github.com/ikram-shah/hybrid-ai")!) { Label("How it works", systemImage: "doc.text") }
                Button { confirmOut = true } label: { Label("Sign out", systemImage: "rectangle.portrait.and.arrow.right") }
            }
        }
        .listStyle(.insetGrouped)
        .navigationTitle("Settings")
        .navigationBarTitleDisplayMode(.large)
        .brandToolbar()
        .confirmationDialog("Start the demo again?", isPresented: $confirmReset, titleVisibility: .visible) { Button("Start again", role: .destructive) { m.resetDemo() } } message: { Text("This removes the ratings made on this phone and starts today's route again.") }
        .confirmationDialog("Sign out?", isPresented: $confirmOut, titleVisibility: .visible) { Button("Sign out", role: .destructive) { withAnimation { signedIn = false } } } message: { Text("Ratings saved on this phone stay here.") }
    }
}
