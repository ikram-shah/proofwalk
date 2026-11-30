// Records the real model answers for "Run a sample bridge" into web/app/public/fixtures.json, so the public try page can
// still show a real cloud result when its call budget or the day's model quota runs out (shown as "Saved cloud answer").
// Run it against the LIVE build (npm -w web/app run build with web/app/.env.local in place), once the demo district in
// Firestore is final, because the saved answer only matches the same bridge data and notes:
//   PW_CHROMIUM=<path to Chrome> npm -w web/app run record:sample
// It makes the sample bridge's real calls (one cloud call for the visit report; the notes are rated with no signal) and
// writes nothing to Firestore (the web app never writes visits there). It prints counts only.
import fs from "node:fs";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const PORT = 4174, BASE = `http://localhost:${PORT}`;
const OUT = new URL("../public/fixtures.json", import.meta.url).pathname;
const server = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort", "--host", "localhost"], { cwd: new URL("..", import.meta.url).pathname, stdio: "ignore", detached: true });
const wait = async () => { for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + "/try")).ok) return; } catch {} await new Promise((r) => setTimeout(r, 500)); } throw new Error("preview did not start"); };
// App Check (reCAPTCHA Enterprise) rejects 127.0.0.1 and headless automation (403, then throttled for 24 h), so serve on
// localhost and open a visible window.
let browser;
try {
  await wait();
  browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), headless: false, args: ["--disable-blink-features=AutomationControlled"] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }); page.setDefaultTimeout(60000);
  await page.goto(BASE + "/try?record=1"); await page.getByTestId("today").waitFor();
  // The provider label is no longer shown on /try (iPhone-frame redesign); the Today screen carries data-live instead.
  const live = await page.getByTestId("today").getAttribute("data-live");
  if (live !== "1") throw new Error("this is not the live build (no Firebase AI Logic label): build with web/app/.env.local, not the mock build");
  // The page shows the bundled district first and swaps in live Firestore when it arrives: wait for that before checking Story Rd.
  await page.locator('[data-testid="today"]:not([data-src="seed (live loading)"])').waitFor({ timeout: 30000 });
  const src = await page.getByTestId("today").getAttribute("data-src");
  if (src !== "live Firestore") throw new Error(`the live district did not load (${src}); check App Check and Firestore, then run again`);
  if (await page.getByTestId("sample-run").isDisabled()) throw new Error("Run a sample bridge is off: Story Rd already has a visit in live Firestore. Reload the demo district first (seed --replace), then record");
  await page.getByTestId("sample-run").click();
  await page.getByTestId("phone-report").waitFor();
  const ledger = await page.getByTestId("ledger").innerText();
  const recs = await page.evaluate(() => globalThis.__pwRecorded ?? []);
  const cloud = recs.filter((r) => r.source === "IN_CLOUD").length;
  if (!cloud) throw new Error(`no real cloud answer was recorded (report line: ${ledger}); check App Check and the model quota, then run again`);
  const old = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : [];
  const byKey = new Map(old.map((r) => [r.key, r])); for (const r of recs) byKey.set(r.key, r);
  fs.writeFileSync(OUT, JSON.stringify([...byKey.values()], null, 1) + "\n");
  console.log(`report line: ${ledger}`);
  console.log(`recorded ${recs.length} answers (${cloud} cloud); fixtures.json now holds ${byKey.size}`);
} catch (e) { console.error(String(e?.message ?? e)); process.exitCode = 1; }
finally { await browser?.close().catch(() => {}); try { process.kill(-server.pid); } catch {} }
