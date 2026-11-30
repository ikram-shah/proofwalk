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
        // The part's name, not the row's middle: on an iPhone 17 the middle is the Still Good button.
        deck.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.5)).tap()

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

    // MARK: Real device, real airplane mode (no -offline: the pill reads the phone's network; no -resetDemo: the phone
    // keeps its saved state). Run with -destination id=<phone UDID>. Screenshots are XCTAttachments (keepAlways).

    /// Step 1 check: the app on the phone says offline from the real network state, not the -offline switch.
    func testDeviceOfflineCheck() {
        launch(["-skipOnboarding"])
        let net = el("net")
        XCTAssertTrue(net.waitForExistence(timeout: 20)); pause(1.5)
        shot("device-today-net")
        let a = XCTAttachment(string: "net pill: \(net.label)"); a.name = "net-label"; a.lifetime = .keepAlways; add(a)
        XCTAssertTrue(net.label.hasPrefix("Offline"), "the phone should be offline (airplane mode); pill reads \(net.label)")
    }

    /// Demo footage on the phone, paced for video (~1.5 s between actions): Today, Lincoln Ave over Caltrain, the Deck
    /// typed (no hold-to-talk), Rate, the follow-up question, Answer, the rated card (hero-deck), Save.
    func testDeviceAirplaneWalk() {
        let gap = 1.5
        continueAfterFailure = false  // Online (no airplane mode) or a missing bridge: stop before any tap.
        // -resetDemo: the phone's saved ratings are dropped at launch, so Lincoln Ave starts at 0 of 8.
        launch(["-resetDemo", "-skipOnboarding"])
        let bridge = el("bridge-33-0177")
        XCTAssertTrue(bridge.waitForExistence(timeout: 20))
        let net = el("net"); XCTAssertTrue(net.waitForExistence(timeout: 5))
        // iOS only launches a freshly installed test runner online (it verifies the developer certificate), so the run
        // starts online and waits up to 300 s for the phone to go to airplane mode (Wi-Fi off) before anything is shot.
        print("WAITING FOR AIRPLANE MODE (pill reads \(net.label))")
        let offBy = Date().addingTimeInterval(300)
        while !net.label.hasPrefix("Offline") && Date() < offBy { pause(1) }
        pause(1); shot("device-today-net")
        let pill = XCTAttachment(string: "net pill: \(net.label)"); pill.name = "net-label"; pill.lifetime = .keepAlways; add(pill)
        XCTAssertTrue(net.label.hasPrefix("Offline"), "airplane mode: pill reads \(net.label)")
        print("STARTING IN 10 s, press record")
        pause(10)
        shot("today-offline"); pause(gap)
        if !bridge.isHittable { app.swipeUp(); pause(gap) }
        bridge.tap()

        let deck = el("part-12")
        XCTAssertTrue(deck.waitForExistence(timeout: 10)); pause(gap)
        let countBefore = el("rated-count").label
        let before = XCTAttachment(string: countBefore); before.name = "rated-count-before"; before.lifetime = .keepAlways; add(before)
        shot("lincoln-ave")
        // The phone was reset (Settings, Start again): Lincoln Ave must start at 0 of 8, or nothing is tapped.
        XCTAssertTrue(countBefore.hasPrefix("0 of 8"), "Lincoln Ave should start at 0 of 8; reads \(countBefore)")
        pause(gap)
        deck.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.5)).tap()

        // A spall with its size and quantity but no location: location is the one gap, so the phone asks for it.
        let note = el("note")
        XCTAssertTrue(note.waitForExistence(timeout: 10)); pause(gap); shot("deck-part")
        note.tap(); pause(gap)
        note.typeText("Spall about 1 inch deep and 6 inches across, about 2 square feet, rebar visible.")
        pause(gap); shot("deck-note-typed")
        el("rate").tap(); pause(0.6); shot("deck-rating")

        // Answer the question the model actually shows (no scripted answer); an unclear one stops the run.
        let answer = el("answer"), save = el("save")
        var asked = 0
        while asked < 3 {
            let deadline = Date().addingTimeInterval(120)
            while !answer.exists && !save.exists && Date() < deadline { pause(0.5) }
            guard answer.exists else { break }
            asked += 1
            let q = app.staticTexts.allElementsBoundByIndex.map(\.label).last { $0.hasSuffix("?") } ?? ""
            let qa = XCTAttachment(string: q); qa.name = "follow-up-\(asked)"; qa.lifetime = .keepAlways; add(qa)
            pause(gap); shot(asked == 1 ? "deck-follow-up" : "deck-follow-up-\(asked)")
            guard let reply = Self.reply(to: q) else { return XCTFail("unclear follow-up question, stopping: \"\(q)\"") }
            pause(gap)
            answer.tap()
            let editor = el("note"); XCTAssertTrue(editor.waitForExistence(timeout: 5))
            if !app.keyboards.firstMatch.waitForExistence(timeout: 3) { editor.tap() }
            pause(gap)
            editor.typeText(reply)
            pause(gap); shot(asked == 1 ? "deck-answer-typed" : "deck-answer-typed-\(asked)")
            el("rate").tap(); pause(0.6)
        }
        XCTAssertGreaterThan(asked, 0, "no follow-up question")
        XCTAssertTrue(save.waitForExistence(timeout: 120)); pause(gap)

        // The rated card: all its text for the record; no "Saved without" line, or nothing is saved.
        let card = el("rated").descendants(matching: .staticText).allElementsBoundByIndex.map(\.label).joined(separator: "\n")
        let ca = XCTAttachment(string: card); ca.name = "rated-card"; ca.lifetime = .keepAlways; add(ca)
        shot("hero-deck")
        XCTAssertFalse(card.contains("Saved without"), "the rated card still has a Saved without line")
        pause(gap)
        save.tap()

        let count = el("rated-count")
        XCTAssertTrue(count.waitForExistence(timeout: 10)); pause(gap)
        shot("lincoln-ave-saved")
        let after = XCTAttachment(string: count.label); after.name = "rated-count-after"; after.lifetime = .keepAlways; add(after)
        pause(gap)
    }

    /// The answer to the follow-up the model shows, from the spall's facts (span 2 north joint near the east curb,
    /// 1 inch deep, 6 inches across, about 2 square feet); nil when the question asks for something else.
    static func reply(to question: String) -> String? {
        let q = question.lowercased()
        func has(_ w: [String]) -> Bool { w.contains { q.contains($0) } }
        if has(["where", "location", "which span", "locate", "which joint"]) { return "Span 2, north joint, near the east curb." }
        if has(["depth", "deep", "diameter", "across", "how big", "size"]) { return "About 1 inch deep, 6 inches across." }
        if has(["width", "wide", "length", "long"]) { return "About 6 inches across." }
        if has(["area", "square", "quantity", "how much", "extent"]) { return "About 2 square feet." }
        return nil
    }

    /// The note on the Part screen with the keyboard up: it scrolls clear of the mic bar and the keyboard (on focus and
    /// after Answer), Done and a tap on empty space put the keyboard away, and one tap brings it back.
    func testPartNoteKeyboard() {
        launch(["-resetDemo", "-skipOnboarding", "-offline"])
        XCTAssertTrue(el("bridge-33-0142").waitForExistence(timeout: 15)); el("bridge-33-0142").tap()
        // Tap the part's name: the row's middle is the Still Good button on narrower phones (iPhone 17).
        XCTAssertTrue(el("part-12").waitForExistence(timeout: 10)); el("part-12").coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.5)).tap()
        let note = el("note"), mic = el("mic")
        XCTAssertTrue(note.waitForExistence(timeout: 10)); pause(0.5)
        note.tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5), "one tap opens the keyboard")
        note.typeText("Unsealed map cracking in span 2 near the north joint, about 40 square feet.\nEfflorescence along the curb line.\nSpall at the drain.")
        pause(1.2); shot("kb-part-typing")
        assertClear(note, of: mic, "note while typing")

        XCTAssertFalse(mic.exists, "compact bar while typing: no big mic")
        el("keyboard-done").tap(); pause(0.6)
        XCTAssertFalse(app.keyboards.firstMatch.exists, "Done puts the keyboard away")
        XCTAssertTrue(mic.waitForExistence(timeout: 2), "the mic is back once the keyboard is away")
        note.tap(); XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5)); pause(0.6)
        // Empty space between the past-inspection card and the note.
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0)).withOffset(CGVector(dx: 0, dy: note.frame.minY - 6)).tap(); pause(0.6)
        XCTAssertFalse(app.keyboards.firstMatch.exists, "a tap outside puts the keyboard away")
        // A tap on text (the "Last time" card), not only on empty space, does the same.
        note.tap(); XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5)); pause(0.6)
        el("last-time").firstMatch.tap(); pause(0.6)
        XCTAssertFalse(app.keyboards.firstMatch.exists, "a tap on the Last time card puts the keyboard away")

        // Answer reopens the note (typed here: -noSpeech); it must come up clear of the bar too.
        el("rate").tap()
        let answer = el("answer")
        if answer.waitForExistence(timeout: 90) {
            answer.tap()
            XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5), "Answer opens the keyboard")
            pause(0.8); shot("kb-part-answer")
            assertClear(el("note"), of: mic, "note after Answer")
        }
    }

    /// The part with the longest name, typing: the part name stays in the title, Done takes the network pill's place,
    /// and the pill comes back when the keyboard goes away.
    func testLongPartNameWhileTyping() {
        launch(["-resetDemo", "-skipOnboarding", "-offline"])
        XCTAssertTrue(el("bridge-33-0142").waitForExistence(timeout: 15)); el("bridge-33-0142").tap()
        XCTAssertTrue(el("part-12").waitForExistence(timeout: 10)); pause(0.5)
        app.swipeUp(); pause(0.5)
        let parts = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'part-'")).allElementsBoundByIndex.filter { $0.isHittable }
        guard let longest = parts.max(by: { $0.label.count < $1.label.count }) else { return XCTFail("no parts") }
        longest.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.5)).tap()
        let note = el("note"); XCTAssertTrue(note.waitForExistence(timeout: 10)); note.tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5)); pause(1)
        shot("kb-long-name")
        let done = el("keyboard-done")
        XCTAssertTrue(done.isHittable, "Done is tappable")
        XCTAssertFalse(el("net").exists, "Done takes the network pill's place while typing")
        let title = app.navigationBars.firstMatch.staticTexts.firstMatch
        XCTAssertTrue(title.exists && !title.label.isEmpty, "the part name stays in the title while typing")
        if title.exists { XCTAssertFalse(title.frame.intersects(done.frame), "the title doesn't run under Done") }
        done.tap(); pause(0.6)
        XCTAssertTrue(el("net").waitForExistence(timeout: 2), "the network pill is back once the keyboard is away")
    }

    /// Bridges search: Search on the keyboard puts it away and keeps the results; scrolling does the same.
    func testBridgesSearchKeyboard() {
        launch(["-resetDemo", "-skipOnboarding", "-offline"])
        XCTAssertTrue(el("next-part").waitForExistence(timeout: 15))
        app.tabBars.buttons["Bridges"].tap()
        let field = app.searchFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10)); field.tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5), "one tap opens the keyboard")
        field.typeText("33-0"); pause(0.6); shot("kb-bridges-typing")
        field.typeText("\n"); pause(0.6)
        XCTAssertFalse(app.keyboards.firstMatch.exists, "Search puts the keyboard away")
        XCTAssertEqual(field.value as? String, "33-0", "the query and results stay")
        field.tap(); XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5))
        app.cells.firstMatch.swipeUp(); pause(0.6)
        XCTAssertFalse(app.keyboards.firstMatch.exists, "scrolling puts the keyboard away")
        shot("kb-bridges-done")
    }

    /// The note's bottom edge sits above the mic (which rides over the bar) and above the keyboard.
    func assertClear(_ note: XCUIElement, of mic: XCUIElement, _ what: String) {
        let kb = app.keyboards.firstMatch
        let kbTop = kb.exists ? kb.frame.minY - 44 : .infinity  // the element leaves out the suggestion row
        XCTAssertTrue(note.isHittable, "\(what): hittable")
        if mic.exists { XCTAssertLessThanOrEqual(note.frame.maxY, mic.frame.minY + 1, "\(what): not under the mic bar") }
        if kb.exists { XCTAssertLessThanOrEqual(note.frame.maxY, kbTop + 1, "\(what): not under the keyboard") }
        // The bar rides on the keyboard: Rate is fully above it.
        let rate = el("rate")
        if kb.exists && rate.exists { XCTAssertLessThanOrEqual(rate.frame.maxY, kbTop + 1, "\(what): Rate not under the keyboard") }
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
