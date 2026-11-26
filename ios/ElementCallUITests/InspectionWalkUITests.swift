import XCTest

/// The 3-minute demo path on the simulator: open the app with no signal, pick the bridge, describe the deck (typed here:
/// -noSpeech), get the on-device rating and its one follow-up question (crack width), answer, save, mark unchanged parts
/// Still Good, finish the bridge (it waits for signal), turn signal back on, and read the visit report.
///
/// AI mode: EC_MODE (TEST_RUNNER_EC_MODE) is passed to the app as EC_AI_MODE. The default is "device": Apple's on-device
/// model, no Firebase and no cloud calls, so test runs never write to the live demo district. EC_MODE=live uses Firebase.
/// Screenshots go to $SHOT_DIR when set (TEST_RUNNER_SHOT_DIR). SHOT_DARK=1 captures in dark mode.
final class InspectionWalkUITests: XCTestCase {
    let app = XCUIApplication()
    var step = 0
    var env: [String: String] { ProcessInfo.processInfo.environment }

    func shot(_ name: String) {
        step += 1
        let png = XCUIScreen.main.screenshot().pngRepresentation
        let a = XCTAttachment(data: png, uniformTypeIdentifier: "public.png"); a.name = name; a.lifetime = .keepAlways; add(a)
        if let dir = env["SHOT_DIR"] {
            try? png.write(to: URL(fileURLWithPath: dir).appendingPathComponent(String(format: "%02d-%@.png", step, name)))
        }
    }
    func pause(_ s: Double) { Thread.sleep(forTimeInterval: s) }
    func el(_ id: String) -> XCUIElement { app.descendants(matching: .any)[id] }
    func launch(_ extra: [String]) {
        app.launchArguments += extra + ["-noSpeech", env["SHOT_DARK"] == "1" ? "-dark" : "-light"]
        let mode = env["EC_MODE"] ?? "device"
        if mode != "live" { app.launchEnvironment["EC_AI_MODE"] = mode }
        // A debug token registered in the console for the iOS app (TEST_RUNNER_APPCHECK_DEBUG_TOKEN); never logged.
        if let t = env["APPCHECK_DEBUG_TOKEN"], !t.isEmpty { app.launchEnvironment["FIRAAppCheckDebugToken"] = t }
        app.launch()
    }

    func testDemoPath() {
        launch(["-resetDemo", "-skipOnboarding", "-offline"])
        let next = el("next-part")
        XCTAssertTrue(next.waitForExistence(timeout: 15))
        XCTAssertTrue(el("net").label.hasPrefix("Offline"))
        pause(1); shot("today-offline")

        el("bridge-33-0142").tap()
        let deck = el("part-12")
        XCTAssertTrue(deck.waitForExistence(timeout: 10)); pause(1); shot("bridge")
        deck.tap()

        // The note leaves out the crack width, so the phone asks for it.
        let note = el("note")
        XCTAssertTrue(note.waitForExistence(timeout: 10)); note.tap()
        note.typeText("Unsealed map cracking in span 2 near the north joint, about 40 square feet.")
        XCTAssertTrue(el("instant-check").waitForExistence(timeout: 3))
        pause(1); shot("part-heard")
        el("rate").tap()

        // The on-device model rates and writes the follow-up question (the first call loads the model: allow time).
        let answer = el("answer")
        if answer.waitForExistence(timeout: 90) {
            pause(1); shot("ask")
            answer.tap()
            let editor = el("note"); XCTAssertTrue(editor.waitForExistence(timeout: 5)); editor.tap()
            editor.typeText("Widest crack is 0.02 inches.")
            el("rate").tap()
            if el("skip").waitForExistence(timeout: 60) { el("skip").tap() }
        }
        let save = el("save")
        XCTAssertTrue(save.waitForExistence(timeout: 90)); pause(1); shot("rated")
        save.tap()

        // Unchanged parts that were Good last time: one tap each.
        XCTAssertTrue(el("rated-count").waitForExistence(timeout: 10))
        let finish = el("finish")
        XCTAssertTrue(finish.waitForExistence(timeout: 5))
        app.swipeUp(); pause(0.8)
        for _ in 0..<4 {
            // Only a button above the bottom bar: one under it would hit Finish.
            let goods = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'good-'")).allElementsBoundByIndex
            guard let good = goods.first(where: { $0.isHittable && $0.frame.maxY < finish.frame.minY - 4 }) else { break }
            good.tap(); pause(0.8)
        }
        shot("bridge-rated")
        finish.tap()
        XCTAssertTrue(el("visit-state").waitForExistence(timeout: 5))
        pause(1.5); shot("bridge-waiting")

        // Signal back: the one cloud call per visit (live) or the labelled code report (device build) runs.
        app.tabBars.buttons["Settings"].tap()
        let sw = app.switches["simulate-offline"]
        XCTAssertTrue(sw.waitForExistence(timeout: 5))
        pause(0.5); shot("settings")
        sw.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.5)).tap()

        app.tabBars.buttons["Sync"].tap()
        let sent = el("sent-33-0142")
        XCTAssertTrue(sent.waitForExistence(timeout: 10))
        let deadline = Date().addingTimeInterval(90)
        while !sent.label.contains("Report ready") && !sent.label.contains("Cloud") && Date() < deadline { pause(1) }
        pause(1); shot("sync")
        sent.tap()
        XCTAssertTrue(el("phone-report").waitForExistence(timeout: 10)); pause(1); shot("report")

        app.tabBars.buttons["Bridges"].tap(); pause(1.5); shot("bridges")
    }

    /// First run: onboarding pages, then the one-tap demo sign-in, then the work list.
    func testFirstRun() {
        step = 100
        launch(["-resetDemo", "-resetOnboarding"])
        let next = el("onboard-next")
        XCTAssertTrue(next.waitForExistence(timeout: 20)); pause(1); shot("onboarding-1")
        next.tap(); pause(1); shot("onboarding-2")
        next.tap(); pause(1); shot("onboarding-3")
        next.tap()
        let signIn = el("sign-in")
        XCTAssertTrue(signIn.waitForExistence(timeout: 10)); pause(0.5); shot("sign-in")
        signIn.tap()
        XCTAssertTrue(el("next-part").waitForExistence(timeout: 20))
    }
}
