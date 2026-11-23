// Eval C: how often an element's condition changes between inspection cycles, from public FHWA NBI element data.
// Input: data/raw/nbi/<ST><YEAR>/<YEAR><ST>_ElementData.xml for two years (download: see HUMAN_TODO / README; read-only public data).
// npm -w eval/runner run evalC -- [--state DE] [--from 2023] [--to 2025]
import fs from "node:fs";
import path from "node:path";
import { ROOT, RESULTS } from "./data";

const args = process.argv.slice(2);
const opt = (n: string, d: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const st = opt("state", "DE"), y0 = opt("from", "2023"), y1 = opt("to", "2025");
const file = (y: string) => path.join(ROOT, "data/raw/nbi", `${st}${y}`, `${y}${st}_ElementData.xml`);

interface Rec { total: number; cs: number[] }
function load(y: string): Map<string, Rec> {
  const xml = fs.readFileSync(file(y), "utf8");
  const m = new Map<string, Rec>();
  for (const blk of xml.split("<FHWAED>").slice(1)) {
    const g = (t: string) => blk.match(new RegExp(`<${t}>([^<]*)</${t}>`))?.[1] ?? null;
    if (g("EPN")) continue; // defect and protective-system rows: element-level only
    const key = `${g("STRUCNUM")}|${g("EN")}`;
    m.set(key, { total: Number(g("TOTALQTY")), cs: [1, 2, 3, 4].map((k) => Number(g(`CS${k}`) ?? 0)) });
  }
  return m;
}
const worst = (r: Rec) => (r.cs[3] > 0 ? 4 : r.cs[2] > 0 ? 3 : r.cs[1] > 0 ? 2 : 1);

if (!fs.existsSync(file(y0)) || !fs.existsSync(file(y1))) { console.error(`missing ${file(y0)} or ${file(y1)}; download the public zips first (README, Eval C)`); process.exit(2); }
const a = load(y0), b = load(y1);
let both = 0, same = 0, up = 0, down = 0, qtyChanged = 0, severe0 = 0, newSevere = 0;
const byEl = new Map<string, { n: number; up: number }>();
for (const [k, r0] of a) {
  const r1 = b.get(k); if (!r1) continue;
  both++;
  const w0 = worst(r0), w1 = worst(r1);
  if (w1 === w0) same++; else if (w1 > w0) up++; else down++;
  if (r0.cs.some((v, i) => v !== r1.cs[i])) qtyChanged++;
  if (w0 >= 3) severe0++;
  if (w0 < 3 && w1 >= 3) newSevere++;
  const en = k.split("|")[1]; const e = byEl.get(en) ?? { n: 0, up: 0 }; e.n++; if (w1 > w0) e.up++; byEl.set(en, e);
}
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const out = {
  source: `FHWA NBI element data, ${st}, ${y0} vs ${y1} (public)`, elementsBothYears: both,
  worstStateSame: r3(same / both), worstStateUp: r3(up / both), worstStateDown: r3(down / both), anyQuantityChanged: r3(qtyChanged / both),
  newCs3or4: r3(newSevere / both), cs3or4AtStart: r3(severe0 / both),
  topElementsByWorsening: [...byEl.entries()].filter(([, v]) => v.n >= 30).map(([en, v]) => ({ element: en, n: v.n, up: r3(v.up / v.n) })).sort((x, y) => y.up - x.up).slice(0, 8),
  note: "Worst state = highest CS with quantity > 0 for the element on the bridge. Records are matched on structure number + element number; bridges not re-inspected between the two years count as unchanged.",
};
console.log(JSON.stringify(out, null, 1));
fs.mkdirSync(RESULTS, { recursive: true });
fs.writeFileSync(path.join(RESULTS, `evalC-${st}-${y0}-${y1}.json`), JSON.stringify(out, null, 1) + "\n");
