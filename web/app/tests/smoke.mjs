// Playwright smoke: the field flow and the review queue on the mock provider against `vite preview`. No network beyond localhost.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const PORT = 4173, BASE = `http://127.0.0.1:${PORT}`;
const server = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], { cwd: new URL("..", import.meta.url).pathname, stdio: "ignore", detached: true });
const wait = async () => { for (let i = 0; i < 60; i++) { try { const r = await fetch(BASE + "/try"); if (r.ok) return; } catch {} await new Promise((r) => setTimeout(r, 500)); } throw new Error("preview did not start"); };
// The queue shows one filter tab at a time: step through the tabs until the row is there.
const openRow = async (page, id) => { for (const t of await page.getByRole("tab").all()) { if (await page.getByTestId(`row-${id}`).count()) break; await t.click(); } await page.getByTestId(`row-${id}`).click(); };
const check = (cond, msg) => { if (!cond) throw new Error("FAIL: " + msg); console.log("ok  " + msg); };
let browser;
try {
  await wait(); console.log("preview up");
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(8000);
  const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(BASE + "/");
  check(await page.getByRole("heading", { name: "The condition call, settled at the element." }).isVisible(), "landing renders");

  // Field flow: deck crack on 33-0142, offline.
  await page.goto(BASE + "/try");
  await page.getByLabel("Simulate no signal (airplane mode)").check();
  await page.getByRole("button", { name: /^12 Deck/ }).first().click();
  const note = page.getByLabel("Field note");
  await note.fill("unsealed map cracking span 2 near north joint, about 40 sf");
  const width = page.locator('[data-key="crack_width"]');
  check((await width.getAttribute("data-present")) === "false", "crack width is missing (amber) before it is typed");
  check((await page.getByTestId("checklist").innerText()).includes("Width decides"), "primary missing item explains why");
  await note.fill("unsealed map cracking span 2 near north joint, about 40 sf, widest 0.02 in");
  check((await width.getAttribute("data-present")) === "true", "crack width ticks as it is typed");
  await page.getByTestId("model-label").waitFor();
  check((await page.getByTestId("model-label").innerText()).includes("MOCK"), "model label comes from the provider response (MOCK offline)");
  const call = await page.getByTestId("call").innerText();
  check(call.includes("CS2 Fair") && call.includes("40 sf") && call.includes("was CS1"), "call box: CS2 Fair, 40 sf, changed since last cycle");
  await page.getByRole("button", { name: "Accept" }).click();
  check((await page.getByTestId("saved").innerText()).includes("syncs"), "saved offline, queued for sync");

  // Bearing section loss asks for remaining thickness.
  await page.getByRole("button", { name: "Back to route" }).click();
  await page.getByTestId("bridge-33-0177").getByRole("button", { name: /^107/ }).click();
  await note.fill("rust bleeding at bearing, some section loss at bottom flange, girder 3 span 2");
  check((await page.getByTestId("call").innerText()).includes("CS3 Poor"), "section loss gives CS3");
  check((await page.locator('[data-key="remaining_thickness"]').getAttribute("data-present")) === "false", "remaining thickness requested");

  // NSPIRE swap.
  await page.getByRole("button", { name: "Back to route" }).click();
  await page.getByRole("button", { name: "Swap to NSPIRE bathroom card" }).click();
  await note.fill("outlet by tub cover missing, wires showing");
  check((await page.getByTestId("call").innerText()).includes("Life-threatening"), "NSPIRE card: exposed conductor is life-threatening");

  // Back online: re-check runs; review queue.
  await page.getByLabel("Simulate no signal (airplane mode)").uncheck();
  await page.getByRole("link", { name: /^Review/ }).click();
  await page.getByTestId("queue").waitFor();
  check((await page.getByTestId("kpi-ready").innerText()).includes("/41"), "queue covers the 41 district bridges");
  await openRow(page, "33-1008");
  check((await page.getByTestId("detail").innerText()).includes("Disagrees"), "33-1008 shows the cloud disagreement");
  await page.getByRole("button", { name: /Use cloud call/ }).click();
  await page.getByTestId("certify").click();
  check((await page.getByTestId("detail").innerText()).includes("Certified"), "manager decides the disagreement and certifies");
  await openRow(page, "33-0142");
  check((await page.getByTestId("detail").innerText()).includes("map cracking"), "the browser-made call reached the queue");
  await page.screenshot({ path: process.env.SMOKE_SHOT ?? "/tmp/elementcall-smoke.png", fullPage: true });
  check(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.join("; ") : ""));
  console.log("smoke: PASS");
} catch (e) { console.error(String(e)); process.exitCode = 1; }
finally { await browser?.close(); try { process.kill(-server.pid, "SIGTERM"); } catch {} }
