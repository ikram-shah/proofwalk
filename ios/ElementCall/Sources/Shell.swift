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
            HStack { Image("Mark").resizable().frame(width: 28, height: 28).clipShape(RoundedRectangle(cornerRadius: DS.Radius.card)); Text("ProofWalk").font(.headline); Spacer()
                if page < 2 { Button("Skip") { done() }.foregroundStyle(DS.t2).accessibilityIdentifier("onboard-skip") } }
                .padding(.horizontal, DS.Space.xl).padding(.top, DS.Space.s)
            TabView(selection: $page) {
                pageView(symbol: "waveform.and.mic", tint: DS.navy, title: "Talk, don't type",
                         body: "Say what you see. The phone rates each part and asks for anything missing.").tag(0)
                pageView(symbol: "antenna.radiowaves.left.and.right.slash", tint: DS.navy, title: "Works with no signal",
                         body: "Speech and ratings run on this phone, under the deck.").tag(1)
                pageView(symbol: "checkmark.icloud.fill", tint: DS.good, title: "Sends itself",
                         body: "With signal back, the cloud checks the visit and writes the report.").tag(2)
            }
            .tabViewStyle(.page(indexDisplayMode: .always))
            .indexViewStyle(.page(backgroundDisplayMode: .always))
            VStack(spacing: DS.Space.s) {
                if page == 1 {
                    Button { askMic() } label: { Label(micAsked ? "Microphone on" : "Allow microphone", systemImage: micAsked ? "checkmark" : "mic.fill") }
                        .buttonStyle(PrimaryButtonStyle()).accessibilityIdentifier("allow-mic")
                } else if page == 2 {
                    Button { askNotifications() } label: { Label(notifAsked ? "Notifications on" : "Allow notifications", systemImage: notifAsked ? "checkmark" : "bell.fill") }
                        .buttonStyle(PrimaryButtonStyle()).accessibilityIdentifier("allow-notifications")
                }
                Button(page < 2 ? "Next" : "Start") { if page < 2 { withAnimation { page += 1 } } else { done() } }
                    .buttonStyle(page == 0 ? AnyButtonStyle(PrimaryButtonStyle()) : AnyButtonStyle(SecondaryButtonStyle()))
                    .accessibilityIdentifier("onboard-next")
                Text(Legal.firstLaunch).font(.caption).foregroundStyle(DS.t2).multilineTextAlignment(.center)
                    .accessibilityIdentifier("disclaimer-onboarding")
            }
            .padding(.horizontal, DS.Space.xl).padding(.bottom, DS.Space.l)
        }
        .background(DS.bg)
        .sensoryFeedback(.selection, trigger: page)
    }
    func pageView(symbol: String, tint: Color, title: String, body: String) -> some View {
        VStack(spacing: DS.Space.l) {
            Spacer()
            ZStack {
                RoundedRectangle(cornerRadius: DS.Radius.phone).fill(tint.opacity(0.12)).frame(width: 148, height: 148)
                Image(systemName: symbol).font(.largeTitle.weight(.semibold)).foregroundStyle(tint).symbolEffect(.bounce, value: page)
            }
            Text(title).font(.largeTitle.bold()).multilineTextAlignment(.center)
            Text(body).font(.body).foregroundStyle(DS.t2).multilineTextAlignment(.center).padding(.horizontal, DS.Space.s)
            Spacer(); Spacer()
        }
        .padding(.horizontal, DS.Space.xl)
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
            VStack(spacing: DS.Space.l) {
                Spacer()
                Image("LaunchLogo").resizable().frame(width: 96, height: 96)
                Text("ProofWalk").font(.largeTitle.bold()).foregroundStyle(.white)
                Text("Bridge inspection by voice").font(.headline).foregroundStyle(.white.opacity(0.75))
                Spacer()
                VStack(spacing: DS.Space.m) {
                    HStack(spacing: DS.Space.m) {
                        Text("AO").font(.headline).frame(width: 44, height: 44).background(DS.hv, in: Circle()).foregroundStyle(DS.hvInk)
                        VStack(alignment: .leading, spacing: 2) { Text("Alex Ortiz").font(.headline); Text("Field inspector · District 4").font(.subheadline).foregroundStyle(.white.opacity(0.7)) }
                        Spacer()
                    }
                    .foregroundStyle(.white).padding(DS.Space.m).background(.white.opacity(0.1), in: RoundedRectangle(cornerRadius: DS.Radius.phone))
                    Button { busy = true; done() } label: {
                        Text("Sign in")
                            .font(.body.weight(.semibold)).frame(maxWidth: .infinity, minHeight: DS.tap)
                            .foregroundStyle(DS.hvInk).background(DS.hv, in: RoundedRectangle(cornerRadius: DS.Radius.phone))
                    }
                    .accessibilityIdentifier("sign-in")
                    Text("Demo account · " + Legal.firstLaunch).font(.footnote).foregroundStyle(.white.opacity(0.6)).multilineTextAlignment(.center)
                }
                .padding(.horizontal, DS.Space.xl).padding(.bottom, DS.Space.xl)
            }
        }
        .preferredColorScheme(.dark)
        .sensoryFeedback(.success, trigger: busy)
    }
}

// MARK: Tabs
enum RootTab: Hashable { case today, bridges, sync, settings }
enum Dest: Hashable { case bridge(String), part(String, String), report(String) }

/// Navigation for the whole app, so any screen can open a bridge or a part (Next, Next bridge).
@MainActor final class Nav: ObservableObject {
    @Published var tab: RootTab = .today
    @Published var today: [Dest] = []
    @Published var bridges: [Dest] = []
    @Published var sync: [Dest] = []
    func openPart(_ sid: String, _ eid: String) { tab = .today; today = [.bridge(sid), .part(sid, eid)] }
    func openBridge(_ sid: String) { tab = .today; today = [.bridge(sid)] }
}

struct MainTabs: View {
    @EnvironmentObject var m: AppModel
    @StateObject private var nav = Nav()
    var body: some View {
        TabView(selection: $nav.tab) {
            Tab("Today", systemImage: "list.bullet.clipboard", value: RootTab.today) {
                NavigationStack(path: $nav.today) { TodayView().navigationDestination(for: Dest.self) { destination($0) } }
            }
            Tab("Bridges", systemImage: "road.lanes", value: RootTab.bridges) {
                NavigationStack(path: $nav.bridges) { BridgesView().navigationDestination(for: Dest.self) { destination($0) } }
            }
            Tab("Sync", systemImage: "arrow.triangle.2.circlepath", value: RootTab.sync) {
                NavigationStack(path: $nav.sync) { SyncView().navigationDestination(for: Dest.self) { destination($0) } }
            }
            .badge(m.waitingCount)
            Tab("Settings", systemImage: "gearshape", value: RootTab.settings) {
                NavigationStack { SettingsView() }
            }
        }
        .environmentObject(nav)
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
}

/// The brand at the top of each tab: the mark and the name on the left, the connection pill on the right.
struct BrandToolbar: ViewModifier {
    func body(content: Content) -> some View {
        content.toolbar {
            ToolbarItem(placement: .topBarLeading) {
                HStack(spacing: DS.Space.s) { Image("Mark").resizable().frame(width: 26, height: 26).clipShape(RoundedRectangle(cornerRadius: DS.Radius.control)); Text("ProofWalk").font(.subheadline.weight(.bold)).lineLimit(1) }
                    .fixedSize()
                    .accessibilityElement(children: .combine).accessibilityLabel("ProofWalk")
            }
            .sharedBackgroundVisibility(.hidden)
            ToolbarItem(placement: .topBarTrailing) { NetPill() }.sharedBackgroundVisibility(.hidden)
        }
    }
}
extension View { func brandToolbar() -> some View { modifier(BrandToolbar()) } }

/// Connection, always shown. With no signal it says the work is running on the phone: "Offline · on-device".
struct NetPill: View {
    @EnvironmentObject var m: AppModel
    var body: some View {
        let n = m.waitingCount
        let sending = m.online && (n > 0 || m.syncing)
        HStack(spacing: DS.Space.xs) {
            if !m.online { Image(systemName: "antenna.radiowaves.left.and.right.slash") }
            else if sending { ProgressView().controlSize(.mini) }
            else { Image(systemName: "wifi") }
            Text(!m.online ? "Offline · on-device" : sending ? "Sending" : "Online")
        }
        .font(.footnote.weight(.semibold))
        .padding(.horizontal, DS.Space.s).padding(.vertical, DS.Space.s)
        .foregroundStyle(m.online ? DS.good : DS.bg)
        .background(m.online ? DS.goodBg : DS.t1, in: Capsule())
        .fixedSize()
        .animation(.smooth, value: m.online)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(!m.online ? "Offline. Running on this phone" + (n > 0 ? ", \(n) to send" : "") : sending ? "Sending \(n == 1 ? "1 visit" : "\(n) visits")" : "Online")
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
                .padding(.horizontal, DS.Space.l).padding(.vertical, DS.Space.m)
                .background(DS.card, in: Capsule())
                .overlay(Capsule().strokeBorder(DS.sep, lineWidth: 1))
                .shadow(color: .black.opacity(0.12), radius: 8, y: 4)
                .padding(.top, DS.Space.s)
                .transition(.move(edge: .top).combined(with: .opacity))
                .accessibilityIdentifier("toast")
                .task(id: t) { try? await Task.sleep(for: .seconds(3)); withAnimation(.smooth) { m.toast = nil } }
        }
    }
}
