import ElementCore
import SwiftUI

@main
struct ElementCallApp: App {
    @StateObject private var model: AppModel
    @StateObject private var job = EvalJob.shared
    @Environment(\.scenePhase) private var phase

    init() {
        // Launch stays on the system's logo screen only while this runs, so it is kept small: Firebase is configured only in live
        // mode, the spec is read once, and the saved state loads off the main thread after the first frame (AppModel.loadTask).
        // EC_AI_MODE=mock: labelled code answers. EC_AI_MODE=device: Apple's on-device model, no Firebase and no cloud calls.
        let live = !["mock", "device"].contains(ProcessInfo.processInfo.environment["EC_AI_MODE"] ?? "") && FirebaseLive.configureIfPresent()
        let spec = try! Spec { name in try String(contentsOf: Bundle.main.url(forResource: "spec/" + name, withExtension: nil)!, encoding: .utf8) }
        let rc = spec.rcDefaults
        let provider = live ? FirebaseHybridProvider(routineModel: rc["model_routine"]!.str!, reviewModel: rc["model_review"]!.str!, maxOutputTokens: rc["max_output_tokens"]!.int!) : nil
        let m = AppModel(spec: spec, firebase: provider)
        _model = StateObject(wrappedValue: m)
        EvalJob.shared.model = m
        EvalJob.registerTasks()
    }

    static var forcedScheme: ColorScheme? {
        let a = ProcessInfo.processInfo.arguments
        return a.contains("-dark") ? .dark : a.contains("-light") ? .light : nil
    }

    var body: some Scene {
        WindowGroup {
            // Light and dark follow the device. Screenshots and demo recordings can force one with -light or -dark.
            RootView().environmentObject(model).environmentObject(job)
                .onChange(of: phase) { _, p in if p == .active { job.resumeIfNeeded() } }
                .task {
                    await model.loadTask?.value
                    guard let fb = model.firebase else { return }
                    do {
                        try await FirebaseLive.signInAndJoin(org: model.state.orgId)
                        await model.pullDistrict()
                        let defaults = Dictionary((model.spec.rcDefaults.obj ?? []).map { ($0.0, $0.1.str ?? $0.1.description) }, uniquingKeysWith: { a, _ in a })
                        let rc = await FirebaseLive.remoteConfig(defaults: defaults)
                        fb.routineModel = rc.routine; fb.reviewModel = rc.review; fb.maxOutputTokens = rc.maxOut
                        model.liveConfig = rc
                        model.mirror = FirestoreMirror(org: model.state.orgId)
                        await model.sync()
                        #if DEBUG
                        // Diagnostics: one tiny cloud call, full error in the log (launch with -cloudProbe).
                        if ProcessInfo.processInfo.arguments.contains("-cloudProbe") {
                            do { let r = try await fb.cloud(MaskedText.trusted("Reply with {\"ok\":true}"), kind: .compile, image: nil); NSLog("ProofWalk probe OK: %@ %@", r.modelId, r.json) }
                            catch { NSLog("ProofWalk probe error: %@", String(describing: error)) }
                        }
                        #endif
                    } catch { model.message = "Live setup: \(error.localizedDescription)" }
                }
        }
    }
}
