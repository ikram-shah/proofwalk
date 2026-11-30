// Playwright smoke: the phone flow and the district sign-off on the mock provider against `vite preview`. No network beyond localhost.
// `npm run smoke` first builds the mock app into dist-mock (`vite build --mode mock`, which exposes no env variables to the app), then
// previews that build, so live Firebase keys in .env.local can never make this test rate or save against live data.
// SMOKE_SHOTS=<dir> also saves a screenshot at each step. PW_CHROMIUM=<path> uses that Chromium binary.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const PORT = 4173, BASE = `http://127.0.0.1:${PORT}`;
const server = spawn("npx", ["vite", "preview", "--mode", "mock", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], { cwd: new URL("..", import.meta.url).pathname, stdio: "ignore", detached: true });
const wait = async () => { for (let i = 0; i < 60; i++) { try { const r = await fetch(BASE + "/try"); if (r.ok) return; } catch {} await new Promise((r) => setTimeout(r, 500)); } throw new Error("preview did not start"); };
const check = (cond, msg) => { if (!cond) throw new Error("FAIL: " + msg); console.log("ok  " + msg); };
const SHOTS = process.env.SMOKE_SHOTS; let shot = 0;
let browser;
try {
  await wait(); console.log("preview up");
  browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM, args: ["--no-sandbox"] } : {});
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(8000);
  const snap = async (name, full = false) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${String(++shot).padStart(2, "0")}-${name}.png`, fullPage: full, animations: "disabled" }); };
  const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(BASE + "/");
  check((await page.getByText("Live demo").count()) === 0, "mock build, not live data");
  check(await page.getByRole("heading", { name: "Every bridge part rated where it stands. Every repair ranked before it costs more." }).isVisible() && (await page.title()) === "ProofWalk: AI-native bridge inspection", "landing renders: tagline H1 and title");
  // Every eval number on the overview and /evals comes from the eval runner's result files, and the docs say the same words.
  const asRun = JSON.parse(readFileSync(new URL("../../../eval/results/v2/summary.json", import.meta.url), "utf8")).splits.test;
  const sum = JSON.parse(readFileSync(new URL("../../../eval/results/v2/rescore-test.json", import.meta.url), "utf8"));
  const A = JSON.parse(readFileSync(new URL("../../../eval/results/v2/apple-on-device-test.json", import.meta.url), "utf8")).A.filter((a) => !a.ambiguous);
  const ph = asRun["apple-on-device"];
  const miss = { keyword: asRun.keyword.sevN - asRun.keyword.sevK, code: sum.code.sevN - sum.code.sevK, phone: ph.sevN - ph.sevK, cloud: sum["gemini-3.5-flash-lite"].sevN - sum["gemini-3.5-flash-lite"].sevK };
  const lead = `Offline, the phone caught ${ph.sevK} of ${ph.sevN} Poor or Severe parts, ${(ph.p50 / 1000).toFixed(1)} s a part, on iPhone 17 in Airplane mode.`;
  const missed = A.filter((a) => a.gold >= 3 && (a.pred ?? 0) < 3);
  const fair = missed.filter((a) => a.pred === 2).length, unrated = missed.filter((a) => a.pred == null).length;
  let lpMiss = "";
  const ladderOk = async () => { for (const [k, v] of Object.entries(miss)) if ((await page.getByTestId(`ladder-${k}`).locator(".ln").innerText()) !== String(v)) return false; return true; };
  {
    check((await page.getByTestId("lp-lead").innerText()) === lead, `landing: "${lead}" from summary.json`);
    check(await ladderOk(), `landing ladder: ${Object.values(miss).join(" / ")} missed, from the result files`);
    const ml = lpMiss = await page.getByTestId("lp-miss").innerText();
    check(missed.every((a) => a.pred !== 1) && ml.includes(`${fair} still flagged as worn, ${unrated} handed back to the inspector`), "landing: the misses, none marked Good, from apple-on-device-test.json");
    check((await page.getByTestId("lp-problem").innerText()).includes("signal"), "landing: the problem section");
    check((await page.getByTestId("lp-how").innerText()).includes("Firebase AI Logic"), "landing: two lanes, labelled Firebase AI Logic");
    check(await page.locator(".hero-ph img").evaluate((i) => i.complete && i.naturalWidth > 0), "landing: the real iPhone still loads");
    const words = (await page.locator("main").innerText()).split(/\s+/).filter(Boolean).length + (await page.locator("header.top nav").innerText()).split(/\s+/).filter(Boolean).length;
    check(words < 300, `landing copy under 300 words (${words}); 290 before the Nov 30 tagline, subheading and hero captions`);
    for (const doc of ["README.md", "docs/submission/DEVPOST.md", "docs/submission/YOUTUBE.md"]) {
      const t = readFileSync(new URL(`../../../${doc}`, import.meta.url), "utf8");
      check(t.includes(lead) && t.includes(ml) && t.includes(`keyword search ${miss.keyword}, rules alone ${miss.code}, rules + phone model ${miss.phone}, rules + Gemini ${miss.cloud}`), `${doc}: the same three lines as the pages`);
    }
  }
  await snap("landing", true);

  for (const old of ["/about", "/eval", "/results"]) {
    await page.goto(BASE + old); await page.getByTestId("eval-page").waitFor();
    check(new URL(page.url()).pathname === "/evals", `${old} redirects to /evals`);
  }
  check((await page.locator("header.top nav").innerText()).includes("Evals") && !(await page.locator("header.top nav").innerText()).includes("Results"), "nav says Evals");
  check((await page.getByTestId("eval-headline").innerText()) === `Yes. ${lead}`, "evals: the answer line, from summary.json");
  check(await ladderOk(), "evals ladder: from the result files");
  check((await page.getByTestId("miss-line").innerText()) === lpMiss, "evals: the misses line matches the overview word for word");
  {
    const cells = await page.getByTestId("eval-matrix").locator("tbody td").allTextContents();
    const want = [1, 2, 3, 4].flatMap((g) => [1, 2, 3, 4, null].map((p) => String(A.filter((a) => a.gold === g && (a.pred ?? null) === p).length)));
    check(cells.length === 20 && cells.every((c, i) => c === want[i]), "evals matrix (collapsed): every cell from apple-on-device-test.json");
    const exact = A.filter((a) => a.pred === a.gold).length, high = A.filter((a) => a.pred != null && a.pred > a.gold).length, low = A.filter((a) => a.pred != null && a.pred < a.gold).length, none = A.filter((a) => a.pred == null).length;
    const eb = async (k) => (await page.getByTestId(`err-${k}`).locator("b").innerText());
    check((await eb("exact")) === String(exact) && (await eb("high")) === String(high) && (await eb("low")) === String(low) && (await eb("none")) === String(none), `evals: which way it errs, ${exact}/${high}/${low}/${none} from apple-on-device-test.json`);
  }
  check(sum["apple-on-device"].n === 348 && (await page.getByTestId("eval-method").textContent()).includes("348 held-out synthetic notes"), "evals: 348 held-out notes, labelled synthetic");
  check((await page.locator(".evalpage > section").count()) === 2 && (await page.locator(".evalpage details").count()) === 2, "evals: two sections and two expanders, nothing else");
  await snap("eval", true);
  await snap("eval", true);

  // Phone, no signal: deck on Story Rd.
  await page.goto(BASE + "/try");
  await page.getByTestId("today").waitFor(); await snap("today");
  await page.getByRole("switch", { name: "No signal" }).check({ force: true });
  await page.getByTestId("bridge-33-0142").click();
  await page.getByTestId("bridge").waitFor(); await snap("bridge");
  await page.getByRole("button", { name: "Talk about the Deck" }).click();
  await page.getByRole("button", { name: /Use the demo note: “unsealed map cracking span 2 near north joint, about 40 sf”/ }).click();
  const list = await page.getByTestId("checklist").innerText();
  check(list.includes("Crack width") && list.includes("Still needed"), "the missing crack width is flagged before rating");
  check(!/photo/i.test(list), "the phone never asks for a photo");
  await snap("part");
  await page.getByTestId("rate").click();
  await page.getByTestId("ask").waitFor();
  check((await page.getByTestId("ask").innerText()).toLowerCase().includes("crack"), "the follow-up question asks for the crack width");
  await snap("ask");
  await page.getByTestId("answer").click();
  await page.getByTestId("note").fill("unsealed map cracking span 2 near north joint, about 40 sf, widest 0.02 in");
  await page.getByTestId("rate").click();
  const rated = await page.getByTestId("rated").innerText();
  check(rated.includes("Fair") && !/CS\d/.test(rated), "rated Fair, in words, no codes");
  await snap("rated");
  await page.getByTestId("save").click();
  check((await page.getByTestId("part-12").innerText()).includes("Fair"), "the deck tile shows Fair");
  for (const b of await page.locator('[data-testid^="good-"]').all()) await b.click();
  await snap("bridge-done");
  await page.getByTestId("finish").click();
  check((await page.getByTestId("bridge-33-0142").innerText()).includes("sends when signal returns"), "finished visit waits for signal");
  check((await page.getByTestId("tab-sent").innerText()).includes("1"), "Sent tab counts one visit waiting");

  // Signal back: the one visit call runs.
  await page.getByRole("switch", { name: "No signal" }).uncheck({ force: true });
  await page.getByTestId("tab-sent").click();
  await page.getByTestId("sent-33-0142").getByText("Tap to see the report").waitFor();
  await page.getByTestId("sent-33-0142").click();
  check((await page.getByTestId("phone-report").innerText()).toLowerCase().includes("checked against past inspections"), "visit report arrives on the phone");
  await snap("phone-report");
  check((await page.getByTestId("ledger").innerText()).match(/\d rated on this phone/) !== null, "the report says where each step ran");

  // District: the new visit waits for sign-off; a Severe bridge asks for the engineer.
  await page.getByRole("link", { name: "Open the dashboard" }).first().click();
  await page.getByTestId("district").waitFor(); await snap("district", true);
  const brief = await page.getByTestId("briefing").innerText();
  check(brief.includes("Story Rd over Coyote Creek") && brief.includes("Just in"), "the phone's visit waits for sign-off, marked just in");
  check((await page.getByTestId("hero").innerText()).includes("Julian St over Caltrain"), "Severe bridge leads the briefing");
  check((await page.getByTestId("fix-first").innerText()).includes("Fix first"), "the dashboard ranks repairs across the district");
  await page.getByTestId("all-bridges").click();
  check((await page.locator('[data-testid^="row-"]').count()) >= 50, "the district lists 50+ bridges");
  await page.getByTestId("row-33-0338").click();
  const rep = await page.getByTestId("report").innerText();
  check(rep.includes("Severe") && rep.includes("Send to repair queue") && rep.includes("Repairs, most urgent first"), "report: Severe part, repair queue button, ranked repairs");
  await snap("report", true);
  await page.getByTestId("sign").click();
  check((await page.getByTestId("confirm-ok").innerText()).includes("Sign off anyway"), "signing a Severe bridge before queuing the repair asks first");
  await page.getByTestId("confirm-ok").click();
  check((await page.getByTestId("signbar").innerText()).includes("Signed off"), "Sam signs off");
  await page.getByRole("link", { name: "District 4" }).click();
  await page.getByTestId("all-bridges").click();
  await page.getByTestId("row-33-0142").click();
  check((await page.getByTestId("parts").innerText()).includes("map cracking"), "the phone's call reached the district report");
  await snap("report-new", true);
  // The phone fits a laptop window: whole phone and its mic, no page scroll.
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(BASE + "/try"); await page.getByTestId("today").waitFor();
  const box = await page.getByTestId("phone").boundingBox();
  check(box && box.y + box.height * 1.0 <= 720 && await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), "the phone fits at 1280x720 with no page scroll");
  await page.goto(BASE + "/no-such-page"); check(await page.getByTestId("not-found").isVisible(), "unknown paths show the 404 page");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE + "/try"); await page.getByTestId("today").waitFor(); await snap("mobile-try");
  await page.goto(BASE + "/district"); await page.getByTestId("district").waitFor(); await snap("mobile-district", true);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= 390), "no sideways scroll at 390 px");
  // Offline browser: the mic says why it can't listen and the note box takes typing.
  const p3 = await browser.newPage({ viewport: { width: 1280, height: 900 } }); p3.setDefaultTimeout(8000);
  p3.on("pageerror", (e) => errors.push(String(e)));
  await p3.goto(BASE + "/try"); await p3.getByTestId("today").waitFor();
  await p3.getByTestId("bridge-33-0177").click(); await p3.getByRole("button", { name: "Talk about the Deck" }).click();
  await p3.context().setOffline(true);
  await p3.getByTestId("mic").dispatchEvent("pointerdown"); await p3.getByTestId("mic").dispatchEvent("pointerup");
  check((await p3.getByTestId("mic-note").innerText()).includes("Type instead"), "offline: the mic explains and switches to typing");
  await p3.getByTestId("note").fill("two sound patches in span 1, about 120 sf"); await p3.getByTestId("rate").click();
  await p3.getByTestId("ask").or(p3.getByTestId("rated")).first().waitFor();
  check(true, "offline: a typed note still rates");
  await p3.context().setOffline(false); await p3.close();
  // One tap: the sample bridge runs a whole visit with no signal, then sends it.
  const p2 = await browser.newPage({ viewport: { width: 1280, height: 900 } }); p2.setDefaultTimeout(15000);
  p2.on("pageerror", (e) => errors.push(String(e)));
  await p2.goto(BASE + "/try"); await p2.getByTestId("today").waitFor();
  await p2.getByTestId("sample-run").click();
  await p2.getByTestId("phone-report").waitFor();
  check((await p2.getByTestId("ledger").innerText()).includes("4 rated on this phone"), "sample bridge: all 4 parts rated on the phone, report on the phone");
  check((await p2.getByTestId("phone-report").innerText()).includes("Reseal the joint"), "sample bridge: the joint over the abutment is fixed first");
  await p2.getByTestId("sample-reset").click();
  check(await p2.getByTestId("sample-run").isEnabled(), "start over: the sample bridge can run again");
  // Signal switch during the sample run: switching it off queues the visit; switching it on sends it once; the words follow the switch.
  const sw = p2.getByRole("switch", { name: "No signal" });
  const reports = async () => (await p2.getByTestId("feed").innerText()).split("Visit report for Story Rd").length - 1;
  await p2.getByTestId("sample-run").click();
  await p2.getByTestId("sample-step").filter({ hasText: "“" }).waitFor(); // rating a part, signal off
  check(await sw.isChecked(), "sample run: signal is off while the phone rates");
  await sw.uncheck({ force: true }); await sw.check({ force: true }); // on, then off again, mid-run: the person has the switch now
  await p2.getByTestId("sample-reset").waitFor();
  await p2.waitForTimeout(2500);
  check(await sw.isChecked(), "sample run: the sample never flips signal back on after the person switched it off");
  check((await p2.getByTestId("sample-step").innerText()).includes("sends when signal returns") && (await reports()) === 0, "signal off mid-run: the visit is saved on the phone, no report sent");
  check((await p2.getByTestId("net").innerText()).toLowerCase().includes("no signal"), "phone pill agrees: no signal");
  await sw.uncheck({ force: true });
  await p2.getByTestId("feed").getByText("Visit report for Story Rd").first().waitFor();
  await p2.waitForTimeout(500);
  check((await reports()) === 1, "signal on: the queued visit sends once");
  await p2.getByTestId("sample-reset").click();
  // Signal switched on mid-run: the visit sends as soon as it is finished, once, and the words never say "No signal".
  await p2.getByTestId("sample-run").click();
  await p2.getByTestId("sample-step").filter({ hasText: "“" }).waitFor();
  await sw.uncheck({ force: true });
  await p2.getByTestId("phone-report").waitFor();
  await p2.waitForTimeout(500);
  check(!(await sw.isChecked()) && (await reports()) === 1, "signal on mid-run: one report, switch still on");
  const stepNow = await p2.getByTestId("sample-step").count() ? await p2.getByTestId("sample-step").innerText() : "";
  check(!/no signal/i.test(stepNow), "signal on mid-run: the sample line never says No signal");
  await p2.close();
  if (SHOTS) { // dark mode captures
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(BASE + "/try?theme=dark"); await page.getByTestId("bridge-33-0142").click(); await snap("dark-bridge");
    await page.getByRole("button", { name: "Talk about the Deck" }).click();
    await page.getByRole("button", { name: /Use the demo note/ }).first().click(); await snap("dark-part");
    await page.goto(BASE + "/district?theme=dark"); await page.getByTestId("district").waitFor(); await snap("dark-district");
    await page.getByTestId("all-bridges").click(); await page.getByTestId("row-33-0338").click(); await snap("dark-report", true);
  }
  check(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.join("; ") : ""));
  console.log("smoke: PASS");
} catch (e) { console.error(String(e)); process.exitCode = 1; }
finally { await browser?.close(); try { process.kill(-server.pid, "SIGTERM"); } catch {} }
