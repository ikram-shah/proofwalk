// Screenshots of every web page and state, desktop (1440x900) and phone (390x844), on the mock build (labelled demo data).
// Run: npm -w web/app run build:mock && node web/app/tests/screens.mjs   (writes docs/screens/web-v3/*.png)
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const PORT = 4174, BASE = `http://127.0.0.1:${PORT}`;
// SCREENS_OUT=<dir> writes elsewhere (e.g. design-pass/before); SCREENS_THEMES=light,dark adds a -dark set; SCREENS_SIZES=desktop limits sizes.
const OUT = process.env.SCREENS_OUT ? process.env.SCREENS_OUT.replace(/\/?$/, "/") : new URL("../../../docs/screens/web-v3/", import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
const THEMES = (process.env.SCREENS_THEMES || "light").split(",");
const server = spawn("npx", ["vite", "preview", "--mode", "mock", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], { cwd: new URL("..", import.meta.url).pathname, stdio: "ignore", detached: true });
const up = async () => { for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + "/")).ok) return; } catch {} await new Promise((r) => setTimeout(r, 500)); } throw new Error("preview did not start"); };
const ALL_SIZES = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const SIZES = Object.fromEntries(Object.entries(ALL_SIZES).filter(([k]) => !process.env.SCREENS_SIZES || process.env.SCREENS_SIZES.split(",").includes(k)));
let browser;
try {
  await up();
  browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  for (const theme of THEMES) for (const [sz, viewport] of Object.entries(SIZES)) {
    const size = theme === "light" ? sz : `${sz}-${theme}`;
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, reducedMotion: "reduce", colorScheme: theme });
    await ctx.addInitScript((t) => { try { localStorage.setItem("pw-theme", t); } catch {} }, theme);
    const page = await ctx.newPage(); page.setDefaultTimeout(10000);
    const shot = async (name, full = true) => { await page.waitForTimeout(700); await page.screenshot({ path: `${OUT}${name}-${size}.png`, fullPage: full }); console.log(name, size); };
    const go = async (path, id) => { await page.goto(BASE + path); if (id) await page.getByTestId(id).waitFor(); };

    await go("/"); await shot("01-overview");
    await go("/evals", "eval-page"); await shot("02-eval-report");
    await go("/district", "district"); await page.waitForTimeout(2500); await shot("03-dashboard", sz === "phone");
    await page.getByTestId("all-bridges").click(); await shot("04-dashboard-all-bridges", sz === "phone");
    await go("/district/33-0338", "report"); await shot("05-bridge-report");
    await go("/try", "today"); await shot("06-try-today", false);
    await page.getByTestId("bridge-33-0142").click(); await page.getByTestId("bridge").waitFor(); await shot("07-try-bridge", false);
    await page.getByRole("button", { name: "Talk about the Deck" }).click();
    await page.getByRole("button", { name: /Use the demo note/ }).first().click(); await shot("08-try-note", false);
    await page.getByTestId("rate").click(); await page.getByTestId("ask").waitFor(); await shot("09-try-question", false);
    await page.getByTestId("answer").click(); await page.getByTestId("note").fill("unsealed map cracking span 2 near north joint, about 40 sf, widest 0.02 in");
    await page.getByTestId("rate").click(); await page.getByTestId("rated").waitFor(); await shot("10-try-rated", false);
    await go("/try", "today"); await page.getByTestId("sample-run").click(); await page.getByTestId("phone-report").waitFor(); await shot("11-try-sample-report", false);
    await page.getByTestId("tab-settings").click(); await shot("12-try-phone-settings", false);
    // States
    await go("/try", "today"); await page.getByTestId("bridge-33-0177").click(); await page.getByRole("button", { name: "Talk about the Deck" }).click();
    await ctx.setOffline(true); await page.getByTestId("mic").dispatchEvent("pointerdown"); await page.getByTestId("mic").dispatchEvent("pointerup");
    await page.getByTestId("mic-note").waitFor(); await shot("13-state-offline-mic", false);
    await ctx.setOffline(false);
    await go("/no-such-page", "not-found"); await shot("14-state-404", false);
    await page.route("**/seed.json", (r) => setTimeout(() => r.continue(), 7000));
    await page.goto(BASE + "/district"); await page.getByTestId("loading").waitFor(); await shot("15-state-loading", false);
    await page.unroute("**/seed.json");
    await page.route("**/seed.json", (r) => r.fulfill({ status: 503, body: "" }));
    await page.goto(BASE + "/district"); await page.getByTestId("load-error").waitFor(); await shot("16-state-load-error", false);
    await page.unroute("**/seed.json");
    await go("/district", "district"); await ctx.setOffline(true); await page.evaluate(() => dispatchEvent(new Event("offline")));
    await page.getByTestId("app-banner").waitFor(); await shot("17-state-offline-banner", false); await ctx.setOffline(false);
    await go("/settings", "settings"); await shot("18-settings");
    await ctx.close();
  }
  console.log("screens: done");
} catch (e) { console.error(String(e)); process.exitCode = 1; }
finally { await browser?.close(); try { process.kill(-server.pid, "SIGTERM"); } catch {} }
