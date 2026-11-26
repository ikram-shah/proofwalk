import BackgroundTasks
import ElementCore
import FoundationModels
import SwiftUI
import UIKit
import UserNotifications

// MARK: On-device model status, in plain words
enum OnDevice {
    static var status: (text: String, ready: Bool) {
        switch SystemLanguageModel.default.availability {
        case .available: return ("Ready", true)
        case .unavailable(.modelNotReady): return ("Downloading", false)
        case .unavailable(.appleIntelligenceNotEnabled): return ("Turn on Apple Intelligence", false)
        case .unavailable(.deviceNotEligible): return ("Not on this phone", false)
        default: return ("Not available", false)
        }
    }
}

// MARK: The on-device check as a background job
/// Runs a bundled set of notes through the same prompt with ONLY_ON_DEVICE, one call at a time, and records each answer.
/// It is a job, not a screen: progress is saved after every note (Documents/eval-job.json + eval-rows.jsonl), it picks up
/// where it stopped after the app is closed or killed, and it posts a notification when it's done.
///
/// What iOS allows, and what this does:
/// - Started from the app, it asks for a continued-processing task (BGContinuedProcessingTask, iOS 26): the system shows
///   its progress and lets it keep running after you leave the app, until it finishes or iOS stops it.
/// - If iOS stops it, or the on-device model refuses to run while the app is in the background, the job pauses with the
///   reason and schedules a BGProcessingTask (overnight, on power) to continue; opening the app also continues it.
/// - The notes, the prompt and every answer stay on the phone; the results file is shared by hand.
@MainActor final class EvalJob: ObservableObject {
    static let shared = EvalJob()
    static let runId = "dev.proofwalk.app.eval.run"        // continued processing (Info.plist: dev.proofwalk.app.eval.*)
    static let resumeId = "dev.proofwalk.app.eval.resume"  // overnight processing fallback

    enum EvalSet: String, Codable, CaseIterable, Identifiable { case v2, seed; var id: String { rawValue }
        var label: String { self == .v2 ? "Full set (660 notes)" : "Seed notes (61)" }
        var resource: String { self == .v2 ? "eval/v2-device" : "eval/seed" } }
    enum Status: String, Codable { case idle, running, paused, done }
    struct Saved: Codable { var set: EvalSet = .seed; var index = 0; var total = 0; var status: Status = .idle; var note = ""
        var exact = 0, scored = 0, answered = 0, onDevice = 0, totalMs = 0; var startedAt: Date?; var finishedAt: Date? }

    @Published private(set) var s = Saved()
    weak var model: AppModel?
    private var loop: Task<Void, Never>?
    private var bgTask: BGContinuedProcessingTask?
    private let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    private var stateFile: URL { dir.appendingPathComponent("eval-job.json") }
    var rowsFile: URL { dir.appendingPathComponent("eval-rows.jsonl") }

    init() { if let d = try? Data(contentsOf: stateFile), let v = try? JSONDecoder().decode(Saved.self, from: d) { s = v } }

    var running: Bool { s.status == .running }
    var progress: Double { s.total > 0 ? Double(s.index) / Double(s.total) : 0 }
    var summaryShort: String {
        switch s.status {
        case .idle: return "Not run"
        case .running: return "\(s.index) of \(s.total)"
        case .paused: return "Paused at \(s.index) of \(s.total)"
        case .done: return "Done · \(s.onDevice) of \(s.answered) on device"
        }
    }
    var summary: String {
        var t = "\(s.index) of \(s.total) notes · answered on this phone \(s.onDevice)"
        if s.onDevice > 0 { t += " · mean \(s.totalMs / s.onDevice) ms" }
        if s.scored > 0 { t += " · exact rating \(s.exact)/\(s.scored)" }
        return t
    }
    private func persist() { if let d = try? JSONEncoder().encode(s) { try? d.write(to: stateFile, options: .atomic) } }

    /// Register before launch finishes (ElementCallApp.init).
    static func registerTasks() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: runId, using: nil) { task in
            Task { @MainActor in EvalJob.shared.attach(task) }
        }
        BGTaskScheduler.shared.register(forTaskWithIdentifier: resumeId, using: nil) { task in
            Task { @MainActor in EvalJob.shared.attach(task) }
        }
    }

    func start(_ set: EvalSet) {
        loop?.cancel(); try? FileManager.default.removeItem(at: rowsFile)
        s = Saved(set: set, total: lines(set).count, status: .running, startedAt: Date()); persist()
        requestContinued(); run()
    }
    func stop() { loop?.cancel(); loop = nil; s.status = .paused; s.note = "Stopped by you. Results so far are kept."; persist(); finishBG(false) }
    /// Continue an unfinished job (app opened, or the overnight task fired).
    func resumeIfNeeded() {
        guard s.status == .running || (s.status == .paused && s.note != "Stopped by you. Results so far are kept."), loop == nil, s.index < s.total else { return }
        s.status = .running; s.note = ""; persist(); requestContinued(); run()
    }
    func resume() { guard s.status == .paused, loop == nil else { return }; s.status = .running; s.note = ""; persist(); requestContinued(); run() }

    private func requestContinued() {
        let r = BGContinuedProcessingTaskRequest(identifier: Self.runId, title: "On-device check", subtitle: "Rating notes on this phone")
        r.strategy = .queue
        do { try BGTaskScheduler.shared.submit(r) } catch { NSLog("ProofWalk eval: continued processing not granted (%@); runs while the app is open", String(describing: error)) }
    }
    private func attach(_ task: BGTask) {
        if let c = task as? BGContinuedProcessingTask {
            bgTask = c; c.progress.totalUnitCount = Int64(max(s.total, 1)); c.progress.completedUnitCount = Int64(s.index)
            c.expirationHandler = { Task { @MainActor in self.pause("iOS ended the background time. It carries on when you open the app or overnight on power.") } }
            if loop == nil { resumeIfNeeded() }
        } else {
            task.expirationHandler = { Task { @MainActor in self.pause("Paused by iOS. It carries on when you open the app.") } }
            resumeIfNeeded()
            Task { while self.loop != nil { try? await Task.sleep(for: .seconds(2)) }; task.setTaskCompleted(success: self.s.status == .done) }
        }
    }
    private func pause(_ why: String) {
        loop?.cancel(); loop = nil; s.status = .paused; s.note = why; persist(); finishBG(false)
        let r = BGProcessingTaskRequest(identifier: Self.resumeId); r.requiresExternalPower = true; r.requiresNetworkConnectivity = false
        try? BGTaskScheduler.shared.submit(r)
    }
    private func finishBG(_ ok: Bool) { bgTask?.setTaskCompleted(success: ok); bgTask = nil }

    private func lines(_ set: EvalSet) -> [Substring] {
        guard let url = Bundle.main.url(forResource: set.resource, withExtension: "jsonl"), let text = try? String(contentsOf: url, encoding: .utf8) else { return [] }
        return text.split(separator: "\n")
    }

    private func run() {
        guard let m = model else { return }
        let all = lines(s.set)
        UIApplication.shared.isIdleTimerDisabled = true
        loop = Task { @MainActor in
            defer { UIApplication.shared.isIdleTimerDisabled = false }
            while s.index < all.count && !Task.isCancelled {
                let line = all[s.index]
                guard let o = try? JSON.parse(String(line)), let id = o["id"]?.str, let note = o["note"]?.str, let pk = o["pack"]?.str, let ci = o["card"],
                      let card = try? m.engine.caller.cards.compile(pk, CardInput.from(ci)) else { s.index += 1; persist(); continue }
                let r = await m.engine.run(card: card, note: note, provider: m.provider, mode: .onlyOnDevice)
                if Task.isCancelled { break }
                // The model refused in the background: keep this note for later rather than record a false miss.
                if r.inference?.source != "ON_DEVICE" && UIApplication.shared.applicationState == .background {
                    pause("The on-device model needs the app open on this phone. It carries on when you open the app."); return
                }
                let num: (Int?) -> JSON = { v in v.map { JSON.number(Double($0)) } ?? JSON.null }
                var fields: [(String, JSON)] = [("k", .string(o["k"]?.str ?? "A")), ("id", .string(id)), ("cs", num(r.result.cs)), ("modelCs", num(r.result.modelCs)),
                    ("defect", r.result.defect.map { JSON.string($0) } ?? JSON.null), ("label", .string(r.result.confidence.label)),
                    ("flagged", .array(r.result.checklist.filter { !$0.present }.map { JSON.number(Double($0.id)) })),
                    ("source", .string(r.inference?.source ?? "NONE")), ("model", .string(r.inference?.modelId ?? "")), ("latencyMs", num(r.inference?.latencyMs)),
                    ("promptTokens", .number(Double(r.prompt.budget.total))), ("status", .string(r.status)), ("schemaValid", .bool(r.schemaValid)),
                    ("parseErrors", .array(r.parseErrors.map { JSON.string($0) })), ("raw", .string(r.rawText)), ("error", r.error.map { JSON.string($0) } ?? JSON.null)]
                // The seed file carries its gold label; the v2 file does not (it is scored on the Mac).
                if let gold = o["cs"]?.int { fields.append(("gold", .number(Double(gold)))); s.scored += 1; if r.result.cs == gold { s.exact += 1 } }
                if let h = try? FileHandle(forWritingTo: rowsFile) { h.seekToEndOfFile(); h.write(Data((JSON.object(fields).description + "\n").utf8)); try? h.close() }
                else { try? Data((JSON.object(fields).description + "\n").utf8).write(to: rowsFile) }
                s.index += 1; s.answered += 1
                if r.inference?.source == "ON_DEVICE" { s.onDevice += 1; s.totalMs += r.inference?.latencyMs ?? 0 }
                persist()
                bgTask?.progress.completedUnitCount = Int64(s.index)
                bgTask?.updateTitle("On-device check", subtitle: "\(s.index) of \(s.total) notes")
                // Stop early when the on-device model is not answering at all (Apple Intelligence off or still downloading).
                if s.answered == 5 && s.onDevice == 0 { pause("The on-device model answered none of the first 5 notes. Check Settings › Apple Intelligence & Siri."); return }
            }
            if !Task.isCancelled && s.index >= all.count { done() }
            loop = nil
        }
    }

    private func done() {
        s.status = .done; s.finishedAt = Date(); s.note = ""; persist(); finishBG(true)
        let c = UNMutableNotificationContent()
        c.title = "On-device check done"
        c.body = "\(s.onDevice) of \(s.answered) notes rated on this phone" + (s.scored > 0 ? ", \(s.exact) exactly right." : ".") + " Share the results from Settings."
        c.sound = .default
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "eval-done", content: c, trigger: nil))
    }

    /// The answers as one JSON array, for `npm run device -w eval/runner -- ingest --file <json>` on the Mac.
    func exportURL() -> URL? {
        guard let t = try? String(contentsOf: rowsFile, encoding: .utf8) else { return nil }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(s.set == .v2 ? "ondevice-v2.json" : "ondevice-seed.json")
        try? ("[" + t.split(separator: "\n").joined(separator: ",\n") + "]\n").write(to: url, atomically: true, encoding: .utf8)
        return url
    }
}

// MARK: The check's screen: start, progress, what runs where, share
struct EvalView: View {
    @EnvironmentObject var job: EvalJob
    @State private var pick: EvalJob.EvalSet = .seed
    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Text(job.s.status == .done ? "Done" : job.running ? "Running" : job.s.status == .paused ? "Paused" : "Ready to run").font(.title2.weight(.bold))
                        Spacer()
                        Text(OnDevice.status.text).font(.footnote.weight(.semibold)).padding(.horizontal, 10).padding(.vertical, 4)
                            .foregroundStyle(OnDevice.status.ready ? DS.good : DS.t2).background(OnDevice.status.ready ? DS.goodBg : DS.concrete, in: Capsule())
                    }
                    ProgressView(value: job.progress).tint(job.s.status == .done ? DS.good : DS.navy).animation(.smooth, value: job.progress)
                    Text(job.s.total > 0 ? job.summary : "Rates a set of written notes on this phone's model and records each answer.").font(.subheadline).foregroundStyle(DS.t2).monospacedDigit()
                    if !job.s.note.isEmpty { Label(job.s.note, systemImage: "pause.circle").font(.footnote).foregroundStyle(DS.fair) }
                }
                .padding(.vertical, 6)
            }
            Section {
                if job.running {
                    Button(role: .destructive) { job.stop() } label: { Label("Stop and keep results", systemImage: "stop.fill") }
                } else if job.s.status == .paused {
                    Button { job.resume() } label: { Label("Continue", systemImage: "play.fill") }.accessibilityIdentifier("eval-continue")
                }
                if !job.running {
                    Picker("Notes", selection: $pick) { ForEach(EvalJob.EvalSet.allCases) { Text($0.label).tag($0) } }
                    Button { job.start(pick) } label: { Label(job.s.status == .idle ? "Run the check" : "Run again from the start", systemImage: "gauge.with.dots.needle.67percent") }
                        .accessibilityIdentifier("eval-run")
                }
                if !job.running, job.s.index > 0, let url = job.exportURL() { ShareLink(item: url) { Label("Share results", systemImage: "square.and.arrow.up") } }
            }
            Section("What runs where") {
                Label("Every note is rated by the model on this phone. Nothing is sent.", systemImage: "iphone")
                Label("You can leave the app: iOS shows the check's progress and keeps it going while it allows.", systemImage: "arrow.down.app")
                Label("If iOS stops it, it pauses after the last saved note and carries on when you open the app, or overnight on power.", systemImage: "moon.zzz")
                Label("You get a notification when it's done.", systemImage: "bell.badge")
            }
            .font(.subheadline).foregroundStyle(DS.t2)
        }
        .navigationTitle("On-device check")
        .navigationBarTitleDisplayMode(.inline)
    }
}
