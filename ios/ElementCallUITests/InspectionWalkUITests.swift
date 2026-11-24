import XCTest

/// Walks one bridge inspection end to end on the simulator: compile cards, call two elements, accept, sync and re-check.
/// Screenshots go to $SHOT_DIR when set (xcodebuild passes TEST_RUNNER_SHOT_DIR through), so the demo is reproducible.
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

    /// Type a note, wait for the model answer (pill leaves "Calling…"), then accept.
    func callElement(bridge: String, element: String, note: String, name: String) {
        app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", bridge)).firstMatch.tap()
        let el = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "\(element) · ")).firstMatch
        XCTAssertTrue(el.waitForExistence(timeout: 10)); pause(1); shot("\(name)-bridge"); el.tap()
        let editor = app.textViews.firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 10)); pause(1.5); shot("\(name)-card")
        editor.tap()
        let parts = note.components(separatedBy: "|")
        for (i, p) in parts.enumerated() {
            editor.typeText(p)
            pause(1); waitForAnswer(); pause(1.5)
            shot("\(name)-note\(i + 1)")
        }
        // Hide the keyboard so Accept is reachable.
        if app.buttons["Done"].exists { app.buttons["Done"].tap() }
        pause(1)
        let accept = app.buttons["Accept"]
        if !accept.isHittable { app.swipeUp() }
        XCTAssertTrue(accept.waitForExistence(timeout: 5)); shot("\(name)-call"); accept.tap()
        pause(2); shot("\(name)-saved")
        app.buttons["Back to bridge"].tap(); pause(1)
        app.navigationBars.buttons.element(boundBy: 0).tap(); pause(1)
    }

    func waitForAnswer() {
        let calling = app.staticTexts["Calling…"]
        let deadline = Date().addingTimeInterval(45)
        while calling.exists && Date() < deadline { pause(0.5) }
    }

    func testWalkOneInspection() {
        app.launchArguments += ["-resetDemo"]
        // A debug token registered in the console for the iOS app (TEST_RUNNER_APPCHECK_DEBUG_TOKEN); never logged.
        if let t = ProcessInfo.processInfo.environment["APPCHECK_DEBUG_TOKEN"], !t.isEmpty { app.launchEnvironment["FIRAAppCheckDebugToken"] = t }
        app.launch()
        XCTAssertTrue(app.staticTexts["ProofWalk"].waitForExistence(timeout: 20))
        pause(6) // sign-in, Remote Config, district pull
        shot("today")
        app.buttons["Compile cards for today's route"].tap()
        let ready = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Cards ready offline'")).firstMatch
        XCTAssertTrue(ready.waitForExistence(timeout: 120))
        pause(1); shot("cards-compiled")

        callElement(bridge: "33-0142", element: "12", note: "unsealed map cracking span 2 near north joint, about 40 sf|, widest 0.02 in.", name: "deck")
        callElement(bridge: "33-0177", element: "107", note: "rust bleeding at bearing, some section loss at bottom flange.", name: "girder")

        app.swipeUp()
        app.buttons["Synced and re-checked"].tap()
        pause(2); shot("synced")
        // Wait for the cloud re-checks to land.
        let deadline = Date().addingTimeInterval(90)
        while app.staticTexts["Waiting"].exists && Date() < deadline { pause(2) }
        pause(2); shot("rechecked")
        let msg = app.staticTexts["syncMessage"]
        if msg.exists { print("SYNC MESSAGE: \(msg.label)") }
    }
}
