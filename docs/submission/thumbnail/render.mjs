// Renders thumbnail.html to docs/submission/thumbnail.png (1500x1000 at 2x = 3000x2000), or .jpg at quality 92 when the PNG is
// over 5 MB, plus a 300px-wide preview (thumbnail-300.png, beside this script, for checking legibility; not uploaded).
// Usage, from the repo root: PW_CHROMIUM=<path to Chrome> node docs/submission/thumbnail/render.mjs
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { statSync, rmSync } from "node:fs";
const { chromium } = createRequire(new URL("../../../web/app/package.json", import.meta.url))("playwright");
const here = new URL(".", import.meta.url).pathname, out = new URL("..", import.meta.url).pathname;
const b = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : { channel: "chrome" });
const p = await b.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 2, colorScheme: "light" });
await p.goto("file://" + here + "thumbnail.html"); await p.evaluate(() => document.fonts.ready);
// Checks: nothing overflows its box or the even outer margin, and every text line is at least 110px tall (22px at 300px wide).
const report = await p.evaluate(() => {
  const M = 72, bad = [];
  for (const e of document.querySelectorAll(".ph, .copy, .copy *, .card *")) {
    const r = e.getBoundingClientRect(); if (!r.width) continue;
    if (r.left < M || r.top < M || r.right > innerWidth - M || r.bottom > innerHeight - M) bad.push(`edge: ${e.className || e.tagName}`);
    if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline") bad.push(`overflow: ${e.className || e.tagName}`);
  }
  const lh = [...document.querySelectorAll(".ln")].map((e) => parseFloat(getComputedStyle(e).lineHeight));
  const all = [...document.querySelectorAll(".ph, .copy")].map((e) => e.getBoundingClientRect());
  const box = { l: Math.min(...all.map((r) => r.left)), r: Math.max(...all.map((r) => r.right)), t: Math.min(...all.map((r) => r.top)), b: Math.max(...all.map((r) => r.bottom)) };
  const chip = document.querySelector(".chip"), card = document.querySelector(".card");
  if (chip.scrollWidth > chip.clientWidth || chip.getBoundingClientRect().right > card.getBoundingClientRect().right) bad.push("chip overflows the card");
  const h3 = document.querySelector(".rc h3"); if (h3 && h3.scrollWidth > h3.clientWidth) bad.push("repairs header overflows");
  for (const w of document.querySelectorAll(".rc .w")) { if (w.scrollWidth > w.clientWidth || w.getBoundingClientRect().right > document.querySelector(".rc").getBoundingClientRect().right - 20) bad.push("reason overflows: " + w.textContent); if (parseFloat(getComputedStyle(w).lineHeight) < 55) bad.push("reason line under 11px at 300px"); }
  for (const e of document.querySelectorAll(".ln")) if (e.scrollWidth > e.clientWidth) bad.push("headline overflows: " + e.textContent);
  return { bad, lineHeights: lh, margins: { left: Math.round(box.l), right: Math.round(innerWidth - box.r), top: Math.round(box.t), bottom: Math.round(innerHeight - box.b) } };
});
console.log(JSON.stringify(report));
const png = out + "thumbnail.png", jpg = out + "thumbnail.jpg";
await p.screenshot({ path: png });
await b.close();
let file = png;
if (statSync(png).size > 5 * 1024 * 1024) { execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "92", png, "--out", jpg], { stdio: "ignore" }); rmSync(png); file = jpg; }
execFileSync("sips", ["--resampleWidth", "300", file, "--out", here + "thumbnail-300.png"], { stdio: "ignore" });
console.log(`${file}: 3000x2000, ${(statSync(file).size / 1048576).toFixed(2)} MB; preview ${here}thumbnail-300.png`);
