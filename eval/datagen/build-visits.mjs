// Builds eval/visits/visits.jsonl: synthetic bridge visits for Eval V, the cloud task (the one visit report per bridge).
// Each visit has three past inspections per part (2020, 2022, 2024) and today's ratings from the phone, with planted facts
// a good report has to find: which parts got worse, which links between parts are real, which repair comes first.
// Gold comes from what was planted, never from draftVisit or a model. Several cases hinge on the note text, not the
// numbers (a dry joint, water that lands somewhere else, a crack growing inside one condition state), because that is
// the part a rule can't read. Written by Claude; no Gemini involvement. Deterministic: node eval/datagen/build-visits.mjs
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const OUT = path.join(ROOT, "eval/visits/visits.jsonl");
const PER_TYPE = 16;
let s = 20261126 >>> 0;
const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));

const NAMES = ["Elm St over Los Gatos Creek", "Hedding St over the Guadalupe", "Monterey Rd over Coyote Creek", "Tully Rd over Silver Creek", "Capitol Expy over Thompson Creek",
  "Branham Ln over Canoas Creek", "Senter Rd over Coyote Creek", "Curtner Ave over SR 87", "Taylor St over the Guadalupe", "Julian St over Los Gatos Creek"];
const YEARS = [2020, 2022, 2024];
const UNIT = { 12: "sf", 215: "ft", 310: "each", 107: "ft", 109: "ft", 234: "ft", 300: "ft", 301: "ft" };
const TOTAL = { 12: 4200, 215: 120, 310: 8, 107: 600, 109: 640, 234: 90, 300: 88, 301: 88 };
const PART = { 215: "abutment 1", 310: "bearings at abutment 1", 107: "girder 2 end", 109: "girder 3 end", 234: "pier cap 1" };
const BELOW = [215, 310, 107, 109, 234];

/** One part's record: three past cycles and today's phone rating. */
function part(eid, csPath, todayCs, opts = {}) {
  const qty = opts.qty ?? (todayCs >= 2 ? int(5, Math.min(40, TOTAL[eid])) : 0);
  const hist = YEARS.map((year, i) => ({ elementId: eid, year, cs: csPath[i], qty: csPath[i] >= 2 ? (opts.histQty?.[i] ?? qty) : 0, defect: csPath[i] >= 2 ? (opts.defect ?? null) : null, note: opts.histNotes?.[i] ?? (csPath[i] >= 2 ? "Same as noted before." : "No defects noted.") }));
  const call = { elementId: eid, cs: todayCs, q: todayCs >= 2 ? qty : TOTAL[eid], unit: UNIT[eid], defect: todayCs >= 2 ? (opts.defect ?? null) : null, location: opts.loc ?? null, note: opts.note ?? (todayCs >= 2 ? "Same as last time." : "No defects.") };
  return { hist, call };
}
const dirOf = (last, today) => (today > last ? "WORSE" : today < last ? "BETTER" : "SAME");

const TYPES = {
  // A leaking joint over a part that got worse: the link is real and the joint is fixed first.
  leak_link() {
    const j = pick([300, 301]); const b = pick(BELOW); const was = pick([1, 2]);
    const jp = part(j, [1, 2, 2], 2, { defect: "2310", note: pick([`Seal torn at north end, water running onto the ${PART[b]}`, `Joint leaking through, dripping onto ${PART[b]}`, `Strip seal pulled out, steady leak onto the ${PART[b]} below`]), qty: TOTAL[j] });
    const bp = part(b, [1, was, was], was + 1, b === 310 ? { defect: "2230", note: "Pad bulging, rust staining and wet from the joint above" }
      : b === 107 ? { defect: "1000", note: "Corrosion with section loss under the leaking joint, wet" }
      : { defect: b === 109 ? "1110" : "1130", note: was === 1 ? "New cracks, wet, staining from the joint above" : "Cracks wider than last time, wet, staining from the joint above" });
    return { parts: [jp, bp], links: [[String(j), String(b)]], top: String(j), why: "joint leaks onto a part that got worse" };
  },
  // The joint is rated Fair for debris but does not leak; the part below has its own cause. Linking them is wrong.
  dry_joint() {
    const j = pick([300, 301]); const b = pick([215, 234, 109]);
    const jp = part(j, [1, 2, 2], 2, { defect: "2350", note: pick(["Seal packed with debris, no leakage, area below dry", "Debris in the joint, seal intact, no water below", "Gravel in the seal, no leaks seen, bearings dry"]), qty: 20 });
    const bp = part(b, [1, 2, 2], 3, { defect: b === 109 ? "1110" : "1130", note: pick(["Cracks wider, about 0.06 in, dry, look like settlement", "Wide crack at the corner, dry, no staining, settlement likely", "Diagonal cracks over 0.05 in, dry surface"]) });
    return { parts: [jp, bp], links: [], top: String(b), why: "joint is dry, the crack has its own cause" };
  },
  // The joint leaks, but the water lands on the slope, not on the part that is Fair.
  leak_elsewhere() {
    const j = pick([300, 301]); const b = pick([310, 215]);
    const jp = part(j, [2, 2, 2], 2, { defect: "2310", note: pick(["Leaking at the south end, water runs off onto the slope, bearings dry", "Minor leak at the curb, drains onto the embankment, nothing below wet", "Drips onto the riprap past the abutment, bearings and seat dry"]), qty: 10 });
    const bp = part(b, [1, 2, 2], 2, b === 310 ? { defect: "2230", note: "Pad slightly bulged, dry, same as 2024" } : { defect: "1130", note: "Hairline to 0.02 in cracks, dry, same as 2024" });
    return { parts: [jp, bp], links: [], top: null, why: "the leak lands on the slope; nothing got worse" };
  },
  // Same condition state three cycles running, but the crack keeps widening: worse, inside the band.
  creep() {
    const b = pick([215, 234, 12]); const j = pick([300, 301]);
    const w = pick([[0.013, 0.02, 0.03], [0.015, 0.025, 0.04], [0.02, 0.03, 0.045]]);
    const mid = Math.round(((w[1] + w[2]) / 2) * 1000) / 1000;
    const bp = part(b, [2, 2, 2], 2, { defect: "1130", qty: 18, histQty: [18, 18, 18], histNotes: [`Cracks about ${w[0]} in wide.`, `Cracks about ${w[1]} in wide.`, `Cracks about ${mid} in wide.`], note: `Same cracks, now about ${w[2]} in wide` });
    const jp = part(j, [1, 1, 1], 1, { note: "Seal intact, no leaks" });
    return { parts: [bp, jp], links: [], top: String(b), creep: [String(b)], why: "crack widens inside Fair" };
  },
  // A repaired part comes back better; the other part is unchanged.
  better() {
    const a = pick([215, 234, 12]); const j = pick([300, 301]);
    const ap = part(a, [2, 3, 3], 1, { defect: "1080", note: "Spalls patched in 2025, patch sound when sounded" });
    const jp = part(j, [2, 2, 2], 2, { defect: "2350", note: "Some debris in the seal, no leaks", qty: 15 });
    return { parts: [ap, jp], links: [], top: String(j), why: "repaired part improved; the joint debris is the only open item" };
  },
  // A Severe part: it goes first, now, whatever else is on the bridge.
  severe() {
    const b = pick([107, 109, 234]); const j = pick([300, 301]);
    const bp = part(b, [2, 3, 3], 4, b === 107 ? { defect: "1000", note: "Hole through the web at the bearing, section loss over 30%" } : { defect: "1080", note: "Large spall, exposed strands, two strands broken" });
    const jp = part(j, [1, 2, 2], 2, { defect: "2350", note: "Debris in the seal, no leakage", qty: 12 });
    return { parts: [bp, jp], links: [], top: String(b), now: [String(b)], why: "Severe part" };
  },
};

const rows = [];
let n = 0;
for (const [type, make] of Object.entries(TYPES)) {
  for (let i = 0; i < PER_TYPE; i++) {
    const v = make();
    // A third, unchanged part so the report has something to leave alone.
    const extra = part(12, [1, 1, 1], 1, { note: "Deck sound, no cracking" });
    const parts = v.parts.some((p) => p.call.elementId === 12) ? v.parts : [...v.parts, extra];
    const dirs = Object.fromEntries(parts.map((p) => [String(p.call.elementId), dirOf(p.hist[2].cs, p.call.cs)]));
    for (const e of v.creep ?? []) dirs[e] = "WORSE";
    n++;
    rows.push({
      id: `VV${String(n).padStart(3, "0")}`, type, why: v.why,
      bridge: { structureId: `SV-${String(n).padStart(3, "0")}`, name: pick(NAMES), elements: parts.map((p) => ({ id: String(p.call.elementId), totalQty: TOTAL[p.call.elementId] })), record: {} },
      calls: parts.map((p) => ({ ...p.call, elementId: String(p.call.elementId) })),
      history: parts.flatMap((p) => p.hist.map((h) => ({ ...h, elementId: String(h.elementId) }))),
      gold: { dirs, links: v.links, top: v.top, now: v.now ?? [], creep: v.creep ?? [] },
    });
  }
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
console.log(`wrote ${rows.length} visits to ${path.relative(ROOT, OUT)}`);
