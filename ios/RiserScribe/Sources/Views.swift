import RiserCore
import SwiftUI
import UIKit

let DISCLAIMER = "RiserScribe drafts, never decides. Every entry is reviewed and signed by the licensed technician. Deadlines come from Florida Rule 69A-46.041 in code, not from a model."
enum RS { static let red = Color(red: 0.90, green: 0.28, blue: 0.30); static let yellow = Color(red: 0.96, green: 0.77, blue: 0.32); static let green = Color(red: 0.27, green: 0.65, blue: 0.35); static let blue = Color(red: 0.37, green: 0.69, blue: 0.94); static let surface = Color(white: 0.11); static let muted = Color(white: 0.68); static let minTouch: CGFloat = 56 }
func classColor(_ c: String) -> Color { c == "impairment" || c == "critical" ? RS.red : c == "noncritical" ? RS.yellow : RS.muted }
func labelText(_ l: String) -> String { ["READY": "Ready to file", "CHECK": "Check this"][l] ?? "Needs your call" }
func labelColor(_ l: String) -> Color { l == "READY" ? RS.green : l == "CHECK" ? RS.yellow : RS.red }

enum Route: Hashable { case building(String), walk(String), review(String), export(String), settings, eval }

struct BigButton: View {
    let title: String; var color: Color = RS.blue; var enabled = true; let action: () -> Void
    var body: some View { Button(action: action) { Text(title).font(.title3.weight(.semibold)).frame(maxWidth: .infinity, minHeight: RS.minTouch) }.buttonStyle(.borderedProminent).tint(color).disabled(!enabled).accessibilityLabel(title) }
}
struct ChipButton: View {
    let title: String; var selected = false; let action: () -> Void
    var body: some View { Button(action: action) { Text(title).font(.body).padding(.horizontal, 12).frame(minHeight: RS.minTouch) }.buttonStyle(.bordered).tint(selected ? RS.blue : .gray).accessibilityLabel(title) }
}
struct Pill: View { let text: String; let color: Color
    var body: some View { Text(text).font(.caption.weight(.semibold)).foregroundColor(color).padding(.horizontal, 8).padding(.vertical, 3).background(color.opacity(0.18)).overlay(RoundedRectangle(cornerRadius: 6).stroke(color)).cornerRadius(6) } }

struct RootView: View {
    @EnvironmentObject var m: AppModel
    @State var path = NavigationPath()
    var body: some View {
        NavigationStack(path: $path) {
            RouteView(path: $path).navigationDestination(for: Route.self) { r in
                switch r {
                case .building(let id): BuildingView(buildingId: id, path: $path)
                case .walk(let id): WalkView(inspectionId: id, path: $path)
                case .review(let id): ReviewView(inspectionId: id, path: $path)
                case .export(let id): ExportView(inspectionId: id)
                case .settings: SettingsView(path: $path)
                case .eval: EvalView()
                }
            }
        }
        .overlay(alignment: .top) { if let msg = m.message { Text(msg).padding().background(RS.surface).cornerRadius(8).onTapGesture { m.message = nil }.padding(.top, 4) } }
    }
}

struct StatusBar: View {
    @EnvironmentObject var m: AppModel
    var body: some View {
        HStack { Pill(text: m.online ? "Online" : "Offline", color: m.online ? RS.green : RS.yellow)
            let n = m.state.jobs.filter { $0.status == "QUEUED" }.count; if n > 0 { Pill(text: "\(n) cloud jobs", color: RS.blue) } }
    }
}

struct RouteView: View {
    @EnvironmentObject var m: AppModel; @Binding var path: NavigationPath
    var body: some View {
        List(m.state.buildings) { b in
            Button { path.append(Route.building(b.id)) } label: {
                VStack(alignment: .leading) { Text(b.alias).font(.title3.weight(.semibold))
                    Text("\(b.systemType) · \(b.occupancy.replacingOccurrences(of: "_", with: " ")) · \(b.sprinklered) · FL · \(m.state.history.filter { $0.buildingId == b.id && $0.status != "corrected" }.count) open from last year").foregroundColor(RS.muted) }
                .frame(minHeight: 64)
            }.accessibilityLabel("Open \(b.alias)")
        }
        .navigationTitle("Today's route")
        .toolbar { ToolbarItem(placement: .topBarLeading) { StatusBar() }; ToolbarItem { Button { path.append(Route.settings) } label: { Image(systemName: "gearshape").frame(minWidth: RS.minTouch, minHeight: RS.minTouch) }.accessibilityLabel("Settings") } }
    }
}

struct BuildingView: View {
    @EnvironmentObject var m: AppModel; let buildingId: String; @Binding var path: NavigationPath
    @State var sys = ""; @State var hz = ""; @State var spr = ""
    var body: some View {
        let b = m.building(buildingId)!
        VStack(alignment: .leading, spacing: 12) {
            Text("System type").foregroundColor(RS.muted); HStack { ForEach(["wet", "dry", "preaction"], id: \.self) { v in ChipButton(title: v, selected: sys == v) { sys = v } } }
            Text("Occupancy hazard").foregroundColor(RS.muted); HStack { ForEach(["light", "ordinary_1", "ordinary_2"], id: \.self) { v in ChipButton(title: v.replacingOccurrences(of: "_", with: " "), selected: hz == v) { hz = v } } }
            Text("Sprinklered").foregroundColor(RS.muted); HStack { ForEach(["full", "partial"], id: \.self) { v in ChipButton(title: v, selected: spr == v) { spr = v } } }
            Text("Scope: sprinklers only (NFPA 25).").font(.footnote).foregroundColor(RS.muted)
            Text("Prior-year findings").font(.headline)
            ScrollView { VStack(alignment: .leading) { ForEach(m.state.history.filter { $0.buildingId == b.id }) { h in Text("\(h.inspectionDate) · \(h.cls) · \(h.rule) · \(h.status): \(h.text)").font(.footnote).foregroundColor(RS.muted) } } }
            Spacer()
            BigButton(title: "Start walk") { path.append(Route.walk(m.startInspection(b, sys, hz, spr))) }
        }.padding().navigationTitle(b.alias)
        .onAppear { if sys.isEmpty { sys = b.systemType; hz = b.occupancy; spr = b.sprinklered } }
    }
}

struct HudView: View {
    @EnvironmentObject var m: AppModel
    var body: some View {
        let p = m.lastProvenance; let src = p?.source ?? "—"
        HStack {
            Pill(text: src == "MOCK" ? "MOCK (not a model)" : src, color: src == "ON_DEVICE" ? RS.green : src == "IN_CLOUD" ? RS.blue : RS.yellow)
            Text(p.map { "\($0.model) · \($0.latencyMs) ms · \($0.bytesSent) B sent\($0.masked ? " · masked" : "")" } ?? "no call yet").font(.caption.monospaced()).foregroundColor(RS.muted)
            Spacer(); Text("dev \(m.state.counters.onDevice) · cloud \(m.state.counters.cloud)").font(.caption2).foregroundColor(RS.muted)
        }.padding(8).background(RS.surface).cornerRadius(8).accessibilityElement(children: .combine).accessibilityLabel("Provenance")
    }
}

struct FindingCard: View {
    @EnvironmentObject var m: AppModel; let f: FindingRec
    var body: some View {
        let red = f.cls == "impairment", amb = f.guardState == "AMBIGUOUS" && !f.techConfirmed
        VStack(alignment: .leading, spacing: 6) {
            HStack { Pill(text: f.cls.uppercased(), color: classColor(f.cls)); Pill(text: labelText(f.label), color: labelColor(f.label)); if f.tag != "NONE" { Pill(text: "\(f.tag) tag", color: f.tag == "RED" ? RS.red : RS.yellow) }; Spacer(); Text(f.rule).font(.caption.monospaced()).foregroundColor(RS.muted) }
            Text(f.text).font(.title3)
            if !f.loc.isEmpty { Text(f.loc).foregroundColor(RS.muted) }
            if amb { Text("Valve position unclear: treated as an impairment until you confirm.").foregroundColor(RS.red).font(.subheadline.weight(.semibold)) }
            if f.guardRaised, let mc = f.modelClass, mc != f.cls { Text("Guard raised this from \(mc) (matched: \(f.guardTrigger ?? "")). The model cannot lower it.").foregroundColor(RS.red).font(.footnote) }
            if f.fromGuard { Text("Added by the safety guard (matched: \(f.guardTrigger ?? "")).").foregroundColor(RS.red).font(.footnote) }
            if red, let due = f.ahjDue { TimelineView(.periodic(from: .now, by: 1)) { _ in Text("AHJ notification deadline if uncorrected: \(m.countdown(due)). Notify owner immediately.").font(.callout.monospaced().weight(.bold)).foregroundColor(RS.red) } }
            ForEach(Array(f.escalations.enumerated()), id: \.offset) { _, e in Text("Escalated by cloud review: \(e.from) → \(e.to). Clock kept from first finding.").foregroundColor(RS.yellow).font(.footnote) }
            if let r = f.repeatOf { Text("Repeat from prior inspection (\(r)).").foregroundColor(RS.yellow).font(.footnote) }
            Text("Note: \(f.note)").font(.footnote).foregroundColor(RS.muted)
        }.padding().background(RS.surface).overlay(RoundedRectangle(cornerRadius: 12).stroke(red || amb ? RS.red : Color.gray.opacity(0.4), lineWidth: red || amb ? 3 : 1)).cornerRadius(12)
        .accessibilityElement(children: .combine)
    }
}

struct WalkView: View {
    @EnvironmentObject var m: AppModel; let inspectionId: String; @Binding var path: NavigationPath
    @State var note = ""; @State var answer = ""
    var body: some View {
        VStack(spacing: 8) {
            if let n = m.firebase?.availabilityNote { Text(n).font(.footnote).foregroundColor(RS.yellow) }
            ScrollView { LazyVStack(spacing: 10) {
                let fs = m.state.findings.filter { $0.inspectionId == inspectionId }.reversed()
                if fs.isEmpty { Text("No findings yet. Type a note the way you would write it on the clipboard, then tap Capture. Works with no signal.").foregroundColor(RS.muted) }
                ForEach(Array(fs)) { FindingCard(f: $0) }
            } }
            HudView()
            if let fu = m.followUp {
                Text(fu.followUp.question).font(.headline)
                if fu.followUp.chips.isEmpty { HStack { TextField("Type or dictate", text: $answer).textFieldStyle(.roundedBorder); ChipButton(title: "Send") { m.answerFollowUp(answer); answer = "" }; ChipButton(title: "Skip") { m.followUp = nil } } }
                else { HStack { ForEach(fu.followUp.chips, id: \.self) { c in ChipButton(title: c) { m.answerFollowUp(c) } } } }
            }
            TextField("Type or use keyboard dictation, e.g. main ctrl vlv clsd no tag", text: $note, axis: .vertical).lineLimit(3...6).font(.title3).textFieldStyle(.roundedBorder).accessibilityLabel("Field note")
            HStack {
                BigButton(title: m.busy ? "Working…" : "Capture", enabled: !m.busy && !note.isEmpty) { UIImpactFeedbackGenerator(style: .medium).impactOccurred(); m.captureNote(inspectionId, note); note = "" }
                BigButton(title: "Review", color: .gray) { path.append(Route.review(inspectionId)) }
            }
        }.padding().navigationTitle("Walk").toolbar { ToolbarItem { StatusBar() } }
    }
}

struct ReviewView: View {
    @EnvironmentObject var m: AppModel; let inspectionId: String; @Binding var path: NavigationPath
    @State var ack = false; @State var showJob: String?; @State var correcting: FindingRec?
    var body: some View {
        let insp = m.inspection(inspectionId)!
        VStack(spacing: 8) {
            ScrollView { LazyVStack(alignment: .leading, spacing: 10) {
                BigButton(title: "Run close check") { m.queueCloseCheck(inspectionId) }
                if !m.online { Text("Offline: cloud jobs wait in the queue and run when signal returns.").foregroundColor(RS.yellow).font(.footnote) }
                if let g = insp.greenTagAllowed { Text(g ? "GREEN tag allowed." : "No GREEN tag: a deficiency from a previous inspection remains (69A-46.041(4)(a)).").foregroundColor(g ? RS.green : RS.red).font(.headline) }
                if let s = insp.closeCheckSummary { Text("Close check: \(s)").font(.footnote).foregroundColor(RS.muted) }
                ForEach(m.state.jobs.filter { $0.inspectionId == inspectionId && $0.status == "QUEUED" }) { j in
                    VStack(alignment: .leading, spacing: 6) {
                        Text(j.kind == "CLOSE_CHECK" ? "Close check (whole report + prior-year history)" : "Second opinion").font(.headline)
                        Text("Only this masked text leaves the phone. Codes, PINs, phones, emails and long numbers are replaced.").font(.footnote).foregroundColor(RS.muted)
                        if showJob == j.id { Text(String(j.maskedPayload.components(separatedBy: j.kind == "CLOSE_CHECK" ? "REPORT (masked):" : "ORIGINAL NOTE (masked):").last?.prefix(600) ?? "")).font(.caption.monospaced()) }
                        if let e = j.error { Text("Last error: \(e)").font(.caption).foregroundColor(RS.red) }
                        HStack { ChipButton(title: showJob == j.id ? "Hide excerpt" : "Show masked excerpt") { showJob = showJob == j.id ? nil : j.id }; ChipButton(title: j.approved ? "Approved, waiting" : "Approve") { if !j.approved { m.approve(j.id) } } }
                    }.padding().background(RS.surface).cornerRadius(10)
                }
                ForEach(m.state.findings.filter { $0.inspectionId == inspectionId }) { f in
                    FindingCard(f: f)
                    ForEach(m.state.proposals.filter { $0.findingId == f.id && $0.status == "PENDING" }) { p in
                        VStack(alignment: .leading) {
                            Text(p.label + (p.stale ? " (stale: finding edited since request)" : "")).font(.headline).foregroundColor(p.escalation ? RS.red : RS.yellow)
                            Text([p.from.map { "\($0) → \(p.to ?? "")" } ?? p.to, p.reason, p.cite].compactMap { $0 }.joined(separator: " · ")).font(.subheadline)
                            HStack { if !p.adviceOnly && !p.stale { ChipButton(title: "Accept") { m.accept(p.id) } }; ChipButton(title: p.adviceOnly ? "Dismiss advice" : "Reject") { m.setProposal(p.id, "REJECTED") } }
                        }.padding(10).background(RS.surface).cornerRadius(8)
                    }
                    if m.state.role == "senior" { ChipButton(title: "Correct this (company rule)") { correcting = f } }
                }
            } }
            Toggle(DISCLAIMER, isOn: $ack).font(.footnote).frame(minHeight: RS.minTouch)
            HStack { BigButton(title: insp.signedOffAt != nil ? "Signed" : "Sign off", color: RS.green, enabled: ack && insp.signedOffAt == nil) { m.signOff(inspectionId) }; BigButton(title: "Export") { path.append(Route.export(inspectionId)) } }
        }.padding().navigationTitle("Review").toolbar { ToolbarItem { StatusBar() } }
        .sheet(item: $correcting) { f in CorrectSheet(f: f) }
    }
}

struct CorrectSheet: View {
    @EnvironmentObject var m: AppModel; @Environment(\.dismiss) var dismiss; let f: FindingRec
    @State var rule = ""; @State var reason = ""
    var body: some View {
        NavigationStack { Form {
            TextField("Why (shown to the team)", text: $reason)
            Picker("Rule line", selection: $rule) { ForEach(m.spec.rules.filter { $0.component == f.comp || $0.cls == f.cls }, id: \.id) { r in Text("\(r.id) · \(r.cls) · \(r.summary)").tag(r.id) } }.pickerStyle(.inline)
        }.navigationTitle("Correct finding").toolbar { ToolbarItem { Button("Save") { m.correct(f.id, ruleId: rule, reason: reason); dismiss() } } } }
        .onAppear { rule = f.rule }
    }
}

struct ExportView: View {
    @EnvironmentObject var m: AppModel; let inspectionId: String
    var body: some View {
        let files = exportFiles()
        VStack(spacing: 10) {
            ScrollView { Text(m.summary(inspectionId)).font(.footnote).frame(maxWidth: .infinity, alignment: .leading)
                ForEach(m.state.findings.filter { $0.inspectionId == inspectionId }) { f in HStack { Text("\(classLabel(f.cls)): \(f.text)").font(.footnote); Spacer(); ChipButton(title: "Copy") { UIPasteboard.general.string = f.text } } } }
            ShareLink(items: files) { Text("Share closeout pack").font(.title3.weight(.semibold)).frame(maxWidth: .infinity, minHeight: RS.minTouch) }.buttonStyle(.borderedProminent)
            BigButton(title: "Copy all", color: .gray) { UIPasteboard.general.string = m.summary(inspectionId) + "\n\n" + m.noticesFor(inspectionId).map { "\($0.0)\n\($0.1)" }.joined(separator: "\n\n") }
        }.padding().navigationTitle("Export")
    }
    /// Native share sheet closeout pack: CSV, summary, owner and AHJ notices (D13).
    func exportFiles() -> [URL] {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("exports"); try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        var out: [URL] = []
        for (name, body) in [("closeout.csv", m.csv(inspectionId)), ("summary.txt", m.summary(inspectionId)), ("notices.txt", m.noticesFor(inspectionId).map { "\($0.0)\n\n\($0.1)" }.joined(separator: "\n\n----\n\n"))] {
            let u = dir.appendingPathComponent(name); try? body.write(to: u, atomically: true, encoding: .utf8); out.append(u)
        }
        return out
    }
}

struct SettingsView: View {
    @EnvironmentObject var m: AppModel; @Binding var path: NavigationPath; @State var taps = 0
    var body: some View {
        Form {
            Picker("Demo role", selection: Binding(get: { m.state.role }, set: { m.setRole($0) })) { Text("tech").tag("tech"); Text("senior").tag("senior") }.pickerStyle(.segmented)
            Text("Provider: \(m.providerLabel)")
            Text("Models (Remote Config): routine \(m.firebase?.routineModel ?? m.spec.rcDefaults["model_routine"]!.str!), review \(m.firebase?.reviewModel ?? m.spec.rcDefaults["model_review"]!.str!)").font(.footnote)
            Text("On-device: \(m.firebase.map { $0.availabilityNote ?? "Apple Foundation Models available" } ?? "not configured (offline build)")").font(.footnote)
            Text("Prompt \(m.spec.promptVersion) · rule pack \(m.spec.rulePackVersion) (draft lines await practitioner review)").font(.footnote)
            Text(DISCLAIMER).font(.footnote)
            if !m.state.teaserShown { HStack { Text("Fire alarm (NFPA 72) next.").foregroundColor(RS.blue); Spacer(); Button("Got it") { m.update { $0.teaserShown = true } } } }
            Button("Demo reset", role: .destructive) { m.demoReset() }.frame(minHeight: RS.minTouch)
            Text("Version 1.0.0").frame(minHeight: RS.minTouch).onTapGesture { taps += 1; if taps >= 7 { taps = 0; path.append(Route.eval) } }
        }.navigationTitle("Settings")
    }
}

/// Hidden Eval screen: runs the bundled 50 notes on-device only, 1.5 s apart, and exports runner-format JSON.
struct EvalView: View {
    @EnvironmentObject var m: AppModel
    @State var log = "Ready. Runs every note ONLY_ON_DEVICE. Export goes to eval/results/device/."; @State var running = false; @State var out: URL?
    var body: some View {
        VStack(spacing: 10) {
            ScrollView { Text(log).font(.caption.monospaced()).frame(maxWidth: .infinity, alignment: .leading) }
            BigButton(title: running ? "Running…" : "Run 50 notes", enabled: !running) { Task { await run() } }
            if let u = out { ShareLink(item: u) { Text("Export results JSON").frame(maxWidth: .infinity, minHeight: RS.minTouch) }.buttonStyle(.borderedProminent) }
        }.padding().navigationTitle("Eval (on-device)")
    }
    func run() async {
        running = true
        let lines = (try? String(contentsOf: Bundle.main.url(forResource: "eval/notes", withExtension: "jsonl")!, encoding: .utf8))?.split(separator: "\n") ?? []
        var per: [JSON] = []; var model = "unknown"
        for (i, l) in lines.enumerated() {
            guard let n = try? JSON.parse(String(l)), let c = n["context"] else { continue }
            let r = await m.capture.run(n["note"]!.str!, ContextHeader(c["systemType"]!.str!, c["occupancyHazard"]!.str!, c["sprinklered"]!.str!), provider: m.provider, mode: .onlyOnDevice)
            if let inf = r.inference { model = inf.modelId }
            per.append(.object([("id", n["id"]!), ("origin", n["origin"]!), ("schemaValid", .bool(r.schemaValid)), ("latencyMs", r.inference.map { .number(Double($0.latencyMs)) } ?? .null), ("source", .string(r.inference?.source ?? "NONE")),
                ("predictions", .array(r.findings.map { .object([("comp", .string($0.comp)), ("modelClass", $0.modelClass.map { .string($0) } ?? .null), ("finalClass", .string($0.finalClass)), ("rule", .string($0.rule)), ("label", .string($0.confidence.label)), ("ruleVerified", .bool($0.confidence.check("ruleVerified"))), ("fromGuard", .bool($0.fromGuard))]) }))]))
            log = "\(i + 1)/\(lines.count) \(n["id"]!.str!): \(r.inference?.source ?? r.error ?? "")"
            try? await Task.sleep(nanoseconds: 1_500_000_000)
        }
        let doc = JSON.object([("provider", .string("device")), ("platform", .string("ios")), ("model", .string(model)), ("promptVersion", .string(m.spec.promptVersion)), ("rulePackVersion", .string(m.spec.rulePackVersion)), ("generatedAt", .string(nowIso())), ("notes", .number(Double(per.count))), ("perNote", .array(per))])
        let u = FileManager.default.temporaryDirectory.appendingPathComponent("ios-device-eval.json"); try? doc.description.write(to: u, atomically: true, encoding: .utf8)
        out = u; running = false; log += "\nDone. Tap Export."
    }
}
