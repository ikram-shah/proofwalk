import ElementCore
import Speech
import SwiftUI
import UserNotifications

// The app around the inspection screens: launch (Info.plist UILaunchScreen: the logo on navy, instant), a short first run,
// a one-tap demo sign-in, then four tabs (Today, Bridges, Sync, Settings) with the brand and a connection pill on each.

enum Appearance: String, CaseIterable, Identifiable { case system, light, dark
    var id: String { rawValue }
    var label: String { rawValue.capitalized }
    var scheme: ColorScheme? { self == .light ? .light : self == .dark ? .dark : nil }
}

struct RootView: View {
    @EnvironmentObject var m: AppModel
    @AppStorage("onboarded") private var onboarded = false
    @AppStorage("signedIn") private var signedIn = false
    @AppStorage("appearance") private var appearance = Appearance.system.rawValue
    var body: some View {
        Group {
            if !onboarded { OnboardingView { withAnimation(.smooth) { onboarded = true } }.transition(.opacity) }
            else if !signedIn { SignInView { withAnimation(.smooth) { signedIn = true } }.transition(.opacity) }
            else { MainTabs().transition(.opacity) }
        }
        .preferredColorScheme(ElementCallApp.forcedScheme ?? Appearance(rawValue: appearance)?.scheme)
        .onAppear {
            let a = ProcessInfo.processInfo.arguments
            if a.contains("-resetOnboarding") { onboarded = false; signedIn = false }
            if a.contains("-skipOnboarding") { onboarded = true; signedIn = true }
        }
    }
}

// MARK: First run
struct OnboardingView: View {
    let done: () -> Void
    @State private var page = 0
    @State private var micAsked = false
    @State private var notifAsked = false
    var body: some View {
        VStack(spacing: 0) {
            HStack { Image("Mark").resizable().frame(width: 28, height: 28).clipShape(RoundedRectangle(cornerRadius: 7)); Text("ProofWalk").font(.headline); Spacer()
                if page < 2 { Button("Skip") { done() }.foregroundStyle(DS.t2).accessibilityIdentifier("onboard-skip") } }
                .padding(.horizontal, 24).padding(.top, 8)
            TabView(selection: $page) {
                pageView(symbol: "waveform.and.mic", tint: DS.navy, title: "Talk through the bridge",
                         body: "Say what you see at each part. The phone pulls out the measurements, asks for the one detail still missing, and rates it Good, Fair, Poor or Severe.").tag(0)
                pageView(symbol: "mic.fill", tint: DS.navy, title: "Your voice stays on the phone",
                         body: "ProofWalk listens only while you hold the mic. Speech turns into text on this phone, so it works under a deck with no signal.").tag(1)
                pageView(symbol: "bell.badge.fill", tint: DS.good, title: "Know when it's sent",
                         body: "Finished bridges wait on the phone and send on their own when signal returns. We'll tell you when the report is in.").tag(2)
            }
            .tabViewStyle(.page(indexDisplayMode: .always))
            .indexViewStyle(.page(backgroundDisplayMode: .always))
            VStack(spacing: 10) {
                if page == 1 {
                    Button { askMic() } label: { Label(micAsked ? "Microphone set" : "Allow microphone", systemImage: micAsked ? "checkmark" : "mic.fill") }
                        .buttonStyle(PrimaryButtonStyle()).accessibilityIdentifier("allow-mic")
                } else if page == 2 {
                    Button { askNotifications() } label: { Label(notifAsked ? "Notifications set" : "Allow notifications", systemImage: notifAsked ? "checkmark" : "bell.fill") }
                        .buttonStyle(PrimaryButtonStyle()).accessibilityIdentifier("allow-notifications")
                }
                Button(page < 2 ? "Continue" : "Get started") { if page < 2 { withAnimation { page += 1 } } else { done() } }
                    .buttonStyle(page == 0 ? AnyButtonStyle(PrimaryButtonStyle()) : AnyButtonStyle(SecondaryButtonStyle()))
                    .accessibilityIdentifier("onboard-next")
            }
            .padding(.horizontal, 24).padding(.bottom, 16)
        }
        .background(DS.bg)
        .sensoryFeedback(.selection, trigger: page)
    }
    func pageView(symbol: String, tint: Color, title: String, body: String) -> some View {
        VStack(spacing: 20) {
            Spacer()
            ZStack {
                RoundedRectangle(cornerRadius: 36).fill(tint.opacity(0.12)).frame(width: 148, height: 148)
                Image(systemName: symbol).font(.system(size: 64, weight: .semibold)).foregroundStyle(tint).symbolEffect(.bounce, value: page)
            }
            Text(title).font(.largeTitle.bold()).multilineTextAlignment(.center)
            Text(body).font(.body).foregroundStyle(DS.t2).multilineTextAlignment(.center).padding(.horizontal, 8)
            Spacer(); Spacer()
        }
        .padding(.horizontal, 28)
    }
    func askMic() {
        if ProcessInfo.processInfo.arguments.contains("-noSpeech") { micAsked = true; return }
        SFSpeechRecognizer.requestAuthorization { _ in AVAudioApplication.requestRecordPermission { _ in Task { @MainActor in micAsked = true } } }
    }
    func askNotifications() {
        if ProcessInfo.processInfo.arguments.contains("-noSpeech") { notifAsked = true; return }
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound]) { _, _ in Task { @MainActor in notifAsked = true } }
    }
}

/// Lets a ternary pick between two button styles.
struct AnyButtonStyle: ButtonStyle {
    private let make: (Configuration) -> AnyView
    init<S: ButtonStyle>(_ s: S) { make = { AnyView(s.makeBody(configuration: $0)) } }
    func makeBody(configuration: Configuration) -> some View { make(configuration) }
}

// MARK: Sign in (demo inspector, one tap)
struct SignInView: View {
    let done: () -> Void
    @State private var busy = false
    var body: some View {
        ZStack {
            Color("BrandNavy").ignoresSafeArea()
            VStack(spacing: 18) {
                Spacer()
                Image("LaunchLogo").resizable().frame(width: 96, height: 96).shadow(color: .black.opacity(0.3), radius: 16, y: 8)
                Text("ProofWalk").font(.largeTitle.bold()).foregroundStyle(.white)
                Text("Bridge inspection, voice first").font(.headline).foregroundStyle(.white.opacity(0.75))
                Spacer()
                VStack(spacing: 12) {
                    HStack(spacing: 12) {
                        Text("SO").font(.headline).frame(width: 44, height: 44).background(DS.hv, in: Circle()).foregroundStyle(DS.hvInk)
                        VStack(alignment: .leading, spacing: 2) { Text("Sam Ortiz").font(.headline); Text("Bridge inspector · District 4").font(.subheadline).foregroundStyle(.white.opacity(0.7)) }
                        Spacer()
                    }
                    .foregroundStyle(.white).padding(14).background(.white.opacity(0.1), in: RoundedRectangle(cornerRadius: 16))
                    Button { busy = true; Task { try? await Task.sleep(for: .milliseconds(500)); done() } } label: {
                        HStack { if busy { ProgressView().tint(DS.hvInk) }; Text(busy ? "Signing in…" : "Sign in as demo inspector") }
                            .font(.body.weight(.bold)).frame(maxWidth: .infinity, minHeight: 54)
                            .foregroundStyle(DS.hvInk).background(DS.hv, in: RoundedRectangle(cornerRadius: 16))
                    }
                    .accessibilityIdentifier("sign-in")
                    Text("Demo account. Real San Jose places, invented bridges and ratings.").font(.footnote).foregroundStyle(.white.opacity(0.6)).multilineTextAlignment(.center)
                }
                .padding(.horizontal, 24).padding(.bottom, 24)
            }
        }
        .preferredColorScheme(.dark)
        .sensoryFeedback(.success, trigger: busy)
    }
}

// MARK: Tabs
enum RootTab: Hashable { case today, bridges, sync, settings }
enum Dest: Hashable { case bridge(String), part(String, String), report(String) }

struct MainTabs: View {
    @EnvironmentObject var m: AppModel
    @State private var tab: RootTab = .today
    @State private var todayPath: [Dest] = []
    @State private var bridgesPath: [Dest] = []
    @State private var syncPath: [Dest] = []
    var body: some View {
        TabView(selection: $tab) {
            Tab("Today", systemImage: "calendar", value: RootTab.today) {
                NavigationStack(path: $todayPath) { TodayView(talkNext: nextPart).navigationDestination(for: Dest.self) { destination($0) } }
            }
            Tab("Bridges", systemImage: "list.bullet.rectangle", value: RootTab.bridges) {
                NavigationStack(path: $bridgesPath) { BridgesView().navigationDestination(for: Dest.self) { destination($0) } }
            }
            Tab("Sync", systemImage: "arrow.triangle.2.circlepath", value: RootTab.sync) {
                NavigationStack(path: $syncPath) { SyncView().navigationDestination(for: Dest.self) { destination($0) } }
            }
            .badge(m.waitingCount)
            Tab("Settings", systemImage: "gearshape", value: RootTab.settings) {
                NavigationStack { SettingsView() }
            }
        }
        .tabViewBottomAccessory {
            // One tap from anywhere: talk about the next part on today's route.
            Button { nextPart() } label: { Label(m.nextPart.map { "Next: \(m.partName($0.0, $0.1)), \(m.state.bridge($0.0)?.name.components(separatedBy: " over ").first ?? "")" } ?? "Route done", systemImage: "mic.fill").font(.subheadline.weight(.semibold)) }
                .disabled(m.nextPart == nil)
                .accessibilityIdentifier("dock-mic")
        }
        .tint(DS.link)
        .overlay(alignment: .top) { ToastView() }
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

/// The brand at the top of each tab: the mark and the name on the left, the connection pill on the right.
struct BrandToolbar: ViewModifier {
    func body(content: Content) -> some View {
        content.toolbar {
            ToolbarItem(placement: .topBarLeading) {
                HStack(spacing: 8) { Image("Mark").resizable().frame(width: 26, height: 26).clipShape(RoundedRectangle(cornerRadius: 6)); Text("ProofWalk").font(.subheadline.weight(.bold)).lineLimit(1) }
                    .fixedSize()
                    .accessibilityElement(children: .combine).accessibilityLabel("ProofWalk")
            }
            .sharedBackgroundVisibility(.hidden)
            ToolbarItem(placement: .topBarTrailing) { NetPill() }.sharedBackgroundVisibility(.hidden)
        }
    }
}
extension View { func brandToolbar() -> some View { modifier(BrandToolbar()) } }

/// Connection, always shown: No signal, Sending, or Online. Work is saved on the phone either way.
struct NetPill: View {
    @EnvironmentObject var m: AppModel
    var body: some View {
        let n = m.waitingCount
        HStack(spacing: 5) {
            if !m.online { Image(systemName: "antenna.radiowaves.left.and.right.slash") }
            else if n > 0 || m.syncing { ProgressView().controlSize(.mini) }
            else { Image(systemName: "wifi") }
            Text(!m.online ? "No signal" : n > 0 ? "Sending" : "Online")
        }
        .font(.footnote.weight(.semibold))
        .padding(.horizontal, 10).padding(.vertical, 5)
        .foregroundStyle(m.online ? DS.good : DS.bg)
        .background(m.online ? DS.goodBg : DS.t1, in: Capsule())
        .fixedSize()
        .animation(.smooth, value: m.online)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(!m.online ? "No signal. Saved on this phone" + (n > 0 ? ", \(n) to send" : "") : n > 0 ? "Sending \(n == 1 ? "1 visit" : "\(n) visits")" : "Online")
        .accessibilityIdentifier("net")
    }
}

/// One-line toasts from the model ("Story Rd sent. Report ready."), sliding in under the status bar.
struct ToastView: View {
    @EnvironmentObject var m: AppModel
    var body: some View {
        if let t = m.toast {
            Label(t, systemImage: "checkmark.circle.fill")
                .font(.subheadline.weight(.semibold)).foregroundStyle(DS.t1)
                .padding(.horizontal, 16).padding(.vertical, 12)
                .background(.regularMaterial, in: Capsule())
                .shadow(color: .black.opacity(0.15), radius: 12, y: 6)
                .padding(.top, 6)
                .transition(.move(edge: .top).combined(with: .opacity))
                .accessibilityIdentifier("toast")
                .task(id: t) { try? await Task.sleep(for: .seconds(3)); withAnimation(.smooth) { m.toast = nil } }
        }
    }
}
