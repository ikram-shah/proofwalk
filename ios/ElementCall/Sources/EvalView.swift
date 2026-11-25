import ElementCore
import SwiftUI
import UIKit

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
