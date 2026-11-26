// Builds web/app/public/district-archive.json: the rest of the demo district for the web dashboard (36 more bridges, 4-6 parts each,
// five past inspection cycles 2016-2024 and this cycle's visit). Web only: seed.json is shared with the iPhone app and stays as it is.
// Run: npx vite-node web/app/scripts/district-archive.ts   (deterministic: a fixed-seed generator, no network, no model)
// Every bridge, structure number and note is invented. The roads and waterways are real San Jose crossings at approximate points.
// Calls and visit reports are worked out by the shared core (callElement, recordCheck, draftVisit) and labelled as seed data.
import fs from "node:fs";
import path from "node:path";
import { compileCard, callElement, parseCall, buildCallPrompt, mockCall, recordCheck, draftVisit } from "../../core/src";

const ORG = "orgs/district-4";
const here = path.dirname(new URL(import.meta.url).pathname);
const docs: Record<string, unknown> = {};
const put = (p: string, d: unknown) => { docs[p] = d; };

// mulberry32: same output on every machine.
let seed = 0x5eed2026;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const between = (a: number, b: number) => Math.round(a + rnd() * (b - a));

type Kind = "pc" | "steel" | "slab" | "rc";
// [name, owner, kind, lat, lng]
const SITES: [string, string, Kind, number, number][] = [
  ["E Santa Clara St over Coyote Creek", "City of San Jose", "rc", 37.3475, -121.8735],
  ["E William St over Coyote Creek", "City of San Jose", "slab", 37.3395, -121.8660],
  ["Keyes St over Coyote Creek", "City of San Jose", "rc", 37.3255, -121.8570],
  ["Berryessa Rd over Coyote Creek", "City of San Jose", "pc", 37.3725, -121.8865],
  ["Brokaw Rd over Coyote Creek", "City of San Jose", "pc", 37.3855, -121.8990],
  ["Hellyer Ave over Coyote Creek", "Santa Clara County", "steel", 37.2735, -121.8075],
  ["Virginia St over Guadalupe River", "City of San Jose", "slab", 37.3220, -121.8890],
  ["San Carlos St over Guadalupe River", "City of San Jose", "rc", 37.3285, -121.8935],
  ["Coleman Ave over Guadalupe River", "City of San Jose", "pc", 37.3445, -121.9060],
  ["Trimble Rd over Guadalupe River", "City of San Jose", "pc", 37.3905, -121.9370],
  ["Tasman Dr over Guadalupe River", "City of San Jose", "steel", 37.4080, -121.9535],
  ["Foxworthy Ave over Guadalupe River", "City of San Jose", "slab", 37.2775, -121.8790],
  ["Meridian Ave over Los Gatos Creek", "City of San Jose", "rc", 37.3045, -121.9130],
  ["Leigh Ave over Los Gatos Creek", "City of San Jose", "slab", 37.3010, -121.9210],
  ["Park Ave over Los Gatos Creek", "City of San Jose", "rc", 37.3295, -121.9025],
  ["King Rd over Silver Creek", "City of San Jose", "slab", 37.3375, -121.8325],
  ["Aborn Rd over Silver Creek", "City of San Jose", "pc", 37.3135, -121.8070],
  ["Yerba Buena Rd over Silver Creek", "Santa Clara County", "slab", 37.2925, -121.7870],
  ["White Rd over Thompson Creek", "City of San Jose", "slab", 37.3375, -121.8015],
  ["Capitol Ave over Penitencia Creek", "City of San Jose", "pc", 37.3965, -121.8695],
  ["Tully Rd over US 101", "Caltrans", "pc", 37.3195, -121.8295],
  ["McKee Rd over US 101", "Caltrans", "pc", 37.3565, -121.8615],
  ["Hedding St over I-880", "Caltrans", "steel", 37.3545, -121.9175],
  ["Stevens Creek Blvd over I-880", "Caltrans", "pc", 37.3235, -121.9475],
  ["Bird Ave over I-280", "Caltrans", "steel", 37.3195, -121.8955],
  ["10th St over I-280", "Caltrans", "pc", 37.3265, -121.8740],
  ["Almaden Expwy over SR 85", "Caltrans", "pc", 37.2465, -121.8795],
  ["Winfield Blvd over SR 85", "Caltrans", "steel", 37.2485, -121.8645],
  ["Santa Teresa Blvd over SR 85", "Caltrans", "pc", 37.2425, -121.8195],
  ["Alma Ave over SR 87", "Caltrans", "steel", 37.3085, -121.8855],
  ["Montague Expwy over I-880", "Santa Clara County", "pc", 37.4055, -121.9105],
  ["Alum Rock Ave over I-680", "Caltrans", "pc", 37.3615, -121.8525],
  ["Capitol Ave over I-680", "Caltrans", "steel", 37.3815, -121.8665],
  ["Monterey Rd over UP rail line", "City of San Jose", "steel", 37.3005, -121.8545],
  ["Branham Ln over UP rail line", "City of San Jose", "rc", 37.2655, -121.8395],
  ["Auzerais Ave over Caltrain", "City of San Jose", "steel", 37.3215, -121.8985],
];

// Parts by bridge type: [element, defect, how fast it wears (chance per two-year cycle of getting one state worse)].
const PARTS: Record<Kind, [string, string, number][]> = {
  pc: [["12", "1130", 0.32], ["109", "1080", 0.12], ["215", "1130", 0.18], ["234", "1080", 0.14], ["300", "2310", 0.38], ["310", "1000", 0.2]],
  steel: [["12", "1080", 0.3], ["107", "1000", 0.34], ["215", "1080", 0.16], ["205", "1080", 0.14], ["301", "2350", 0.4], ["311", "1000", 0.3]],
  slab: [["38", "1120", 0.26], ["215", "1130", 0.18], ["331", "1080", 0.2], ["301", "2310", 0.36]],
  rc: [["12", "1080", 0.3], ["110", "1130", 0.2], ["215", "1080", 0.16], ["234", "1120", 0.16], ["300", "2310", 0.36]],
};
const LOC: Record<string, string[]> = {
  "12": ["span 1", "span 2", "spans 2 and 3", "near the east joint", "over the west lane"], "38": ["span 1 soffit", "span 2 soffit", "near abutment 1"],
  "107": ["girder 2 bottom flange", "bearing area, girders 1 and 4", "splice plates, girder 3"], "109": ["girder 3 end", "girder 1 bottom flange"], "110": ["girder 2, span 1", "girder 4 near pier 1"],
  "205": ["column 2", "columns 3 and 4"], "215": ["abutment 1", "abutment 2"], "234": ["pier 1 cap", "pier 2 cap"], "331": ["east parapet", "west parapet"],
  "300": ["north joint", "east joint"], "301": ["joint 1", "joint 2"], "310": ["abutment 1 bearings", "pier 1 bearings"], "311": ["rocker bearings at pier 2", "abutment 2 rockers"],
};
// Field-note wording per defect and condition, the way an inspector writes it.
function noteFor(defect: string, cs: number, loc: string, q: number, unit: string): string {
  const qty = `${q} ${unit}`;
  if (cs === 1) return pick(["no defects noted", "sounded, no delaminations", "no change, no defects"]);
  const t: Record<string, string[]> = {
    "1080": ["", `spall at ${loc}, ${qty}, no exposed rebar`, `spalls with exposed rebar at ${loc}, ${qty}`, `spalls with exposed rebar and section loss at ${loc}, ${qty}, warrants structural review`],
    "1120": ["", `efflorescence at ${loc}, no rust staining, ${qty}`, `efflorescence with rust staining at ${loc}, ${qty}`, `heavy efflorescence and rust staining at ${loc}, ${qty}, warrants structural review`],
    "1130": ["", `cracks at ${loc}, widest 0.02 in, ${qty}`, `cracks at ${loc}, widest 0.06 in, ${qty}`, `cracks at ${loc}, widest 0.12 in, ${qty}, warrants structural review`],
    "1000": ["", `freckled rust at ${loc}, ${qty}, no section loss`, `section loss at ${loc}, ${qty}, remaining thickness 0.4 in`, `section loss with perforation at ${loc}, ${qty}, warrants structural review`],
    "2310": ["", `minor dripping at ${loc}, ${qty}`, `seal torn at ${loc}, water running through, ${qty}`, `seal missing at ${loc}, water and debris onto the bearing seat, ${qty}`],
    "2350": ["", `joint partly filled with debris at ${loc}, ${qty}`, `joint full of debris at ${loc}, seal damaged, ${qty}`, `joint packed solid at ${loc}, deck ends bearing, ${qty}`],
  };
  return t[defect][cs - 1];
}
const unitOf = (id: string) => compileCard("bridge", { structureId: "", bridgeName: "", elementId: id, totalQty: 0, fractureCritical: false, last: null, overrides: [] }).element.unit;
const SEED = "seed (worked out in code, not a model)";
const RECORD = { "B.SP.09": "1", "B.C.01": "6", "B.C.02": "6", "B.C.03": "7", "B.C.07": "7", "B.C.08": "6", "B.IE.01": "2", "B.IE.02": "20261123", "B.IE.12": "A1|I3" };
const YEARS = [2016, 2018, 2020, 2022, 2024];

let n = 0;
for (const [name, owner, kind, lat, lng] of SITES) {
  const id = `33-${String(410 + n * 7).padStart(4, "0")}`; n++;
  const len = between(90, 420), width = between(36, 84);
  const parts = PARTS[kind].filter((_, i) => i < 4 || rnd() < 0.7);
  const age = rnd(); // older bridges start worse and wear faster
  const els = parts.map(([eid, defect, wear]) => {
    const unit = unitOf(eid);
    const total = unit === "sf" ? len * width : unit === "each" ? between(4, 16) : eid === "215" || eid === "300" || eid === "301" ? width * 2 : eid === "331" ? len * 2 : len * between(4, 7);
    const loc = pick(LOC[eid] ?? ["span 1"]);
    let cs = age > 0.8 && rnd() < 0.5 ? 2 : 1; let q = cs > 1 ? Math.max(1, Math.round(total * 0.02)) : 0;
    const past = YEARS.map((year) => {
      if (rnd() < wear * (0.15 + 0.45 * age)) { cs = Math.min(4, cs + 1); q = Math.max(q, 1); }
      if (cs > 1) q = Math.min(total, Math.round(q * (1.2 + rnd() * 0.5)) + 1);
      if (cs >= 3 && rnd() < 0.35) { cs = 2; q = Math.max(1, Math.round(q * 0.3)); } // repaired in that cycle
      return { year, cs, qty: cs > 1 ? q : 0, defect: cs > 1 ? defect : null, note: cs > 1 ? noteFor(defect, cs, loc, q, unit) : "No defects noted." };
    });
    // This cycle: the same, a little more of it, or one state worse.
    const last = past[past.length - 1];
    let now = last.cs; let qn = last.qty;
    if (rnd() < wear * (0.2 + 0.5 * age)) now = Math.min(4, now + 1);
    if (now > 1) qn = Math.min(total, Math.max(1, Math.round((qn || total * 0.015) * (1.1 + rnd() * 0.4))));
    return { eid, defect, unit, total, loc, past, now, qn, fc: eid === "107" && rnd() < 0.3 };
  });
  const r = rnd();
  const status = r < 0.12 ? "scheduled" : r < 0.42 ? "ready" : "signed";
  // Severe parts on archive bridges were reported and signed earlier; the open Severe decision stays the seed's Julian St (the demo story).
  if (status === "ready") for (const e of els) e.now = Math.min(e.now, 3);
  put(`${ORG}/bridges/${id}`, { name, owner, routeOrder: 100 + n, status: status === "scheduled" ? "scheduled" : "synced", pack: "bridge", archive: true, at: [lat, lng],
    elements: els.map((e) => ({ id: e.eid, totalQty: e.total, fractureCritical: e.fc })), record: RECORD });
  for (const e of els) for (const h of e.past) put(`${ORG}/bridges/${id}/history/${e.eid}-${h.year}`, { elementId: e.eid, ...h });
  if (status === "scheduled") continue;

  // Signed visits from Aug to Oct; reports waiting for sign-off came in this month.
  const day = status === "ready" ? between(2, 22) : between(0, 70);
  const base = status === "ready" ? Date.parse("2026-11-01T16:00:00Z") + day * 864e5 : Date.parse("2026-08-10T16:00:00Z") + day * 864e5;
  const iid = `seed-${id}`;
  const calls: { elementId: string; cs: number | null; q: number | null; note: string; defect: string | null; changeExplained: boolean }[] = [];
  els.forEach((e, k) => {
    const lastH = e.past[e.past.length - 1];
    const card = compileCard("bridge", { structureId: id, bridgeName: name, elementId: e.eid, totalQty: e.total, fractureCritical: e.fc, last: { year: lastH.year, cs: lastH.cs, qty: lastH.qty, defect: lastH.defect, note: lastH.note }, overrides: [] });
    const note = noteFor(e.defect, e.now, e.loc, e.qn, e.unit);
    const model = parseCall(JSON.stringify(mockCall(buildCallPrompt(card, note).text, note))).call;
    const r0 = callElement(card, note, model, []);
    const call = { ...r0, cs: e.now, q: e.now > 1 ? e.qn : r0.q };
    put(`${ORG}/inspections/${iid}/calls/${iid}-${e.eid}`, {
      structureId: id, elementId: e.eid, pack: "bridge", note, defect: e.now > 1 ? e.defect : call.defect, cs: call.cs, q: call.q, unit: call.unit, location: call.location,
      attachments: [], label: call.confidence.label, missing: call.checklist.filter((c) => !c.present).map((c) => c.id),
      source: "MOCK", modelId: SEED, edited: false, rev: 0, createdAt: new Date(base + k * 9 * 60e3).toISOString(),
    });
    calls.push({ elementId: e.eid, cs: call.cs, q: call.q, note, defect: e.now > 1 ? e.defect : call.defect, changeExplained: true });
  });
  const issues = recordCheck("bridge", { elements: els.map((e) => ({ id: e.eid, totalQty: e.total, unit: e.unit, lastCs: e.past[e.past.length - 1].cs })), calls, record: RECORD });
  const history = els.flatMap((e) => e.past.map((h) => ({ elementId: e.eid, year: h.year, cs: h.cs, qty: h.qty, defect: h.defect, note: h.note })));
  const report = draftVisit("bridge", calls, history, issues);
  const doneAt = new Date(base + els.length * 9 * 60e3).toISOString();
  put(`${ORG}/inspections/${iid}`, { structureId: id, inspector: "seed", startedAt: new Date(base).toISOString(), syncedAt: doneAt, doneAt, recordIssues: issues, report, reportBy: { source: "MOCK", modelId: SEED, at: doneAt } });
  if (status === "signed") put(`${ORG}/certifications/${id}-${doneAt.slice(0, 10)}`, { structureId: id, inspectionId: iid, by: "seed-manager", at: new Date(base + 3 * 864e5).toISOString(), calls: calls.length });
}

const out = { note: "Invented demo data for the web dashboard only (the iPhone uses seed.json). Real San Jose roads and waterways at approximate points; every structure, number, note and rating is fictional. Calls and visit reports are worked out by the shared core and labelled as seed data, not model output.", orgId: "district-4", docs };
fs.writeFileSync(path.resolve(here, "../public/district-archive.json"), JSON.stringify(out) + "\n");
console.log(`district archive: ${SITES.length} bridges, ${Object.keys(docs).length} docs`);
