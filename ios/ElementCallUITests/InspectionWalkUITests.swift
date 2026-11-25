import XCTest

/// Walks one bridge inspection end to end on the simulator: compile cards on Route, call two elements in the sheet, accept, then Outbox sync and re-check.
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

    /// Open a bridge on the Route tab, open one element's call sheet, type the note in parts,
    /// wait for the model answer each time (badge leaves "Calling…"), accept, then close the sheet and go back.
    func callElement(bridge: String, element: String, note: String, name: String) {
        let row = app.buttons["bridge-\(bridge)"].exists ? app.buttons["bridge-\(bridge)"]
            : app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", bridge)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10)); row.tap()
        let el = app.buttons["element-\(element)"]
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
        // Keyboard toolbar "Done" hides the keyboard and brings back the bottom bar with Accept.
        let kbDone = app.toolbars.buttons["Done"]
        if kbDone.exists { kbDone.tap() } else if app.buttons["Done"].exists { app.buttons["Done"].tap() }
        pause(1)
        let accept = app.buttons["Accept"]
        XCTAssertTrue(accept.waitForExistence(timeout: 5)); shot("\(name)-call"); accept.tap()
        let done = app.buttons["savedDone"]
        XCTAssertTrue(done.waitForExistence(timeout: 5)); pause(1.5); shot("\(name)-saved")
        done.tap(); pause(1)
        app.navigationBars.buttons.element(boundBy: 0).tap(); pause(1)
    }

    func waitForAnswer() {
        let calling = app.staticTexts["Calling…"]
        // The call starts after the idle pause, so wait for it to start before waiting for it to finish.
        _ = calling.waitForExistence(timeout: 4)
        let deadline = Date().addingTimeInterval(45)
        while calling.exists && Date() < deadline { pause(0.5) }
    }

    func testWalkOneInspection() {
        app.launchArguments += ["-resetDemo"]
        // A debug token registered in the console for the iOS app (TEST_RUNNER_APPCHECK_DEBUG_TOKEN); never logged.
        if let t = ProcessInfo.processInfo.environment["APPCHECK_DEBUG_TOKEN"], !t.isEmpty { app.launchEnvironment["FIRAAppCheckDebugToken"] = t }
        app.launch()
        XCTAssertTrue(app.navigationBars["Route"].waitForExistence(timeout: 20))
        pause(6) // sign-in, Remote Config, district pull
        shot("today")
        let compile = app.buttons["compileCards"]
        XCTAssertTrue(compile.waitForExistence(timeout: 20)); compile.tap()
        let ready = app.staticTexts["cardsReady"]
        XCTAssertTrue(ready.waitForExistence(timeout: 120))
        pause(1); shot("cards-compiled")

        callElement(bridge: "33-0142", element: "12", note: "unsealed map cracking span 2 near north joint, about 40 sf|, widest 0.02 in.", name: "deck")
        callElement(bridge: "33-0177", element: "107", note: "rust bleeding at bearing, some section loss at bottom flange.", name: "girder")

        // Accept already syncs when online; Sync now covers a missed one.
        app.tabBars.buttons["Outbox"].tap()
        pause(2)
        let syncNow = app.navigationBars.buttons["Sync now"]
        if syncNow.exists && syncNow.isEnabled { syncNow.tap() }
        pause(2); shot("synced")
        // Wait for the cloud re-checks to land.
        let deadline = Date().addingTimeInterval(90)
        while app.staticTexts["Waiting"].exists && Date() < deadline { pause(2) }
        pause(2); shot("rechecked")
        let msg = app.staticTexts["syncMessage"]
        if msg.exists { print("SYNC MESSAGE: \(msg.label)") }
    }
}
