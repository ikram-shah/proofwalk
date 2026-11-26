import AVFoundation
import Speech
import SwiftUI

/// Talk instead of type. Apple's speech recogniser, on the phone when the device supports it (no signal needed),
/// appending each finished phrase to the note. The keyboard is always the fallback.
@MainActor final class Talk: ObservableObject {
    @Published private(set) var on = false
    @Published private(set) var interim = ""
    @Published private(set) var started: Date?
    @Published private(set) var denied = Talk.permissionDenied
    /// Microphone loudness, 0 to 1, for the live waveform.
    @Published private(set) var level: Double = 0
    private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "en-US"))
    private let audio = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var onFinal: ((String) -> Void)?

    /// Speech needs the recogniser and, for no signal, on-device recognition. UI tests launch with -noSpeech to type instead.
    var available: Bool { !denied && (recognizer?.isAvailable ?? false) && !ProcessInfo.processInfo.arguments.contains("-noSpeech") }
    var offline: Bool { recognizer?.supportsOnDeviceRecognition ?? false }

    static var permissionDenied: Bool {
        [.denied, .restricted].contains(SFSpeechRecognizer.authorizationStatus()) || AVAudioApplication.shared.recordPermission == .denied
    }
    /// Speech in a few words, for the part screen and Settings: where it runs, or why it can't, so the keyboard isn't a surprise.
    var status: (text: String, icon: String, ok: Bool) {
        if ProcessInfo.processInfo.arguments.contains("-noSpeech") { return ("Typing (test run)", "keyboard", false) }
        if denied { return ("Mic off · allow it in Settings", "mic.slash", false) }
        guard let r = recognizer else { return ("No speech on this phone · type", "keyboard", false) }
        if !r.isAvailable { return (r.supportsOnDeviceRecognition ? "Speech unavailable · type" : "Speech needs signal here · type", "keyboard", false) }
        return r.supportsOnDeviceRecognition ? ("On-device speech", "waveform", true) : ("Speech uses the network", "waveform", true)
    }

    func start(_ onFinal: @escaping (String) -> Void) {
        guard !on else { return }
        self.onFinal = onFinal
        SFSpeechRecognizer.requestAuthorization { status in
            Task { @MainActor in
                guard status == .authorized else { self.denied = true; return }
                AVAudioApplication.requestRecordPermission { ok in
                    Task { @MainActor in if ok { self.begin() } else { self.denied = true } }
                }
            }
        }
    }

    private func begin() {
        guard let recognizer, recognizer.isAvailable, !on else { return }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.record, mode: .measurement, options: .duckOthers)
            try session.setActive(true, options: .notifyOthersOnDeactivation)
            let req = SFSpeechAudioBufferRecognitionRequest()
            req.shouldReportPartialResults = true
            if recognizer.supportsOnDeviceRecognition { req.requiresOnDeviceRecognition = true }
            req.addsPunctuation = true
            let input = audio.inputNode
            input.installTap(onBus: 0, bufferSize: 1024, format: input.outputFormat(forBus: 0)) { [weak self] buf, _ in
                req.append(buf)
                // RMS of the buffer, mapped to 0...1 for the waveform.
                guard let ch = buf.floatChannelData?[0], buf.frameLength > 0 else { return }
                var sum: Float = 0; for i in 0..<Int(buf.frameLength) { sum += ch[i] * ch[i] }
                let rms = sqrt(sum / Float(buf.frameLength)); let v = Double(min(1, max(0, (20 * log10(max(rms, 1e-6)) + 50) / 40)))
                Task { @MainActor in self?.level = v }
            }
            audio.prepare(); try audio.start()
            request = req; on = true; started = Date(); interim = ""
            task = recognizer.recognitionTask(with: req) { [weak self] result, error in
                Task { @MainActor in
                    guard let self, self.on else { return }
                    if let result {
                        if result.isFinal { self.commit(result.bestTranscription.formattedString) } else { self.interim = result.bestTranscription.formattedString }
                    }
                    if error != nil { self.teardown() }
                }
            }
        } catch { teardown() }
    }

    /// Stop listening. What was heard so far goes into the note.
    func stop() {
        guard on else { return }
        if !interim.isEmpty { commit(interim) }
        teardown()
    }

    private func commit(_ text: String) {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        interim = ""
        if !t.isEmpty { onFinal?(t) }
    }

    private func teardown() {
        if audio.isRunning { audio.stop(); audio.inputNode.removeTap(onBus: 0) }
        request?.endAudio(); task?.cancel()
        request = nil; task = nil; on = false; started = nil; interim = ""; level = 0
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}
