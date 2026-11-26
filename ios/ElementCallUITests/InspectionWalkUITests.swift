import XCTest

/// Walks one bridge visit end to end on the simulator, the same path as the web smoke test:
/// Today → bridge → talk about a part (typed here: -noSpeech) → one follow-up question → rating → Save,
/// a "Still Good" part, Done with this bridge, then Sent → the visit report.
/// Screenshots go to $SHOT_DIR when set (xcodebuild passes TEST_RUNNER_SHOT_DIR through). Set SHOT_DARK=1 to capture in dark mode.
final class InspectionWalkUITests: XCTestCase {
    let app = XCUIApplication()
    var step = 0

    func shot(_ name: String) {
        step += 1
        let png = XCUIScreen.main.screenshot().pngRepresentation
        let a = XCTAttachment(data: png, uniformTypeIdentifier: "public.png"); a.name = name; a.lifetime = .keepAlways; add(a)
        if let dir = ProcessInfo.processInfo.environment["SHOT_DIR"] {
            try? png.write(to: URL(fileURLWithPath: dir).appendingPathComponent(String(format: "%02d-%@.png", step, name)))
        }
    }
    func pause(_ s: Double) { Thread.sleep(forTimeInterval: s) }
    func el(_ id: String) -> XCUIElement { app.descendants(matching: .any)[id] }

    func testWalkOneVisit() {
        app.launchArguments += ["-resetDemo", "-noSpeech", "-skipOnboarding", ProcessInfo.processInfo.environment["SHOT_DARK"] == "1" ? "-dark" : "-light"]
        // A debug token registered in the console for the iOS app (TEST_RUNNER_APPCHECK_DEBUG_TOKEN); never logged.
        if let t = ProcessInfo.processInfo.environment["APPCHECK_DEBUG_TOKEN"], !t.isEmpty { app.launchEnvironment["FIRAAppCheckDebugToken"] = t }
        app.launch()
        XCTAssertTrue(app.navigationBars["Today"].waitForExistence(timeout: 20))
        pause(4) // sign-in, Remote Config, district pull
        shot("today")

        let bridge = el("bridge-33-0142")
        XCTAssertTrue(bridge.waitForExistence(timeout: 10)); bridge.tap()
        let deck = el("part-12")
        XCTAssertTrue(deck.waitForExistence(timeout: 10)); pause(1); shot("bridge")
        deck.tap()

        // Leave out the quantity so the phone asks for it.
        let note = el("note")
        XCTAssertTrue(note.waitForExistence(timeout: 10)); note.tap()
        note.typeText("unsealed map cracking span 2 near north joint, widest 0.02 in.")
        pause(1); shot("part-note")
        let rate = el("rate")
        XCTAssertTrue(rate.waitForExistence(timeout: 5)); rate.tap()

        // One follow-up question (on-device model can take a few seconds), then answer it by typing.
        let answer = el("answer")
        if answer.waitForExistence(timeout: 45) {
            pause(1); shot("ask")
            answer.tap()
            let editor = el("note"); XCTAssertTrue(editor.waitForExistence(timeout: 5)); editor.tap()
            editor.typeText(" About 40 sf.")
            el("rate").tap()
            if el("skip").waitForExistence(timeout: 3) { el("skip").tap() }
        }
        let save = el("save")
        XCTAssertTrue(save.waitForExistence(timeout: 45)); pause(1); shot("rated")
        save.tap()

        // Good last time and unchanged: one tap.
        let good = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'good-'")).firstMatch
        if good.waitForExistence(timeout: 5) { good.tap(); pause(1) }
        shot("bridge-rated")
        let finish = el("finish")
        XCTAssertTrue(finish.waitForExistence(timeout: 5)); finish.tap()
        pause(2); shot("bridge-done")

        app.tabBars.buttons["Sync"].tap()
        let sent = el("sent-33-0142")
        XCTAssertTrue(sent.waitForExistence(timeout: 10))
        // The report arrives with signal: one cloud call live, worked out in code in the demo.
        let deadline = Date().addingTimeInterval(90)
        while !(sent.label.contains("Tap to see")) && Date() < deadline { pause(2) }
        shot("sent")
        sent.tap()
        XCTAssertTrue(el("phone-report").waitForExistence(timeout: 10)); pause(1); shot("report")

        app.tabBars.buttons["Bridges"].tap(); pause(1.5); shot("bridges")
        let map = app.segmentedControls.buttons["Map"]
        if map.waitForExistence(timeout: 3) { map.tap(); pause(3); shot("bridges-map"); app.segmentedControls.buttons["List"].tap() }
        app.tabBars.buttons["Settings"].tap(); pause(1); shot("settings")
        el("eval").tap(); pause(1); shot("eval")
    }

    /// First run: onboarding pages, then the one-tap demo sign-in, then Today.
    func testFirstRun() {
        step = 100
        app.launchArguments += ["-resetDemo", "-noSpeech", "-resetOnboarding", ProcessInfo.processInfo.environment["SHOT_DARK"] == "1" ? "-dark" : "-light"]
        app.launch()
        let next = el("onboard-next")
        XCTAssertTrue(next.waitForExistence(timeout: 20)); pause(1); shot("onboarding-1")
        next.tap(); pause(1); shot("onboarding-2")
        next.tap(); pause(1); shot("onboarding-3")
        next.tap()
        let signIn = el("sign-in")
        XCTAssertTrue(signIn.waitForExistence(timeout: 10)); pause(0.5); shot("sign-in")
        signIn.tap()
        XCTAssertTrue(app.navigationBars["Today"].waitForExistence(timeout: 20))
    }
}
