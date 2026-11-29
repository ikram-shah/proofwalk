// Builds firebase/seed/seed.json (and web/app/public/seed.json) from a small hand-written description.
// Run: npx vite-node firebase/seed/build.ts   (deterministic; calls and visit reports are computed with the shared core, labelled as seed data)
// Every bridge, structure number, place name and note below is invented for the demo.
import fs from "node:fs";
import path from "node:path";
import { compileCard, callElement, parseCall, buildCallPrompt, mockCall, recordCheck, draftVisit } from "../../web/core/src";

const ORG = "orgs/district-4";
const here = path.dirname(new URL(import.meta.url).pathname);
const docs: Record<string, unknown> = {};
const put = (p: string, d: unknown) => { docs[p] = d; };

/** Past inspections of one part, oldest first: [year, condition 1-4, quantity, defect id or null, note]. */
type Cycle = [number, number, number, string | null, string];
type El = { id: string; totalQty: number; fractureCritical?: boolean; past: Cycle[]; note?: string; cs?: number };
type Status = "today" | "synced" | "signed" | "scheduled";
type Bridge = { id: string; name: string; owner: string; routeOrder: number; status: Status; elements: El[]; recordBlank?: string[]; demoNotes?: { elementId: string; note: string }[] };

const FULL_RECORD = { "B.SP.09": "1", "B.C.01": "6", "B.C.02": "6", "B.C.03": "7", "B.C.07": "7", "B.C.08": "6", "B.IE.01": "2", "B.IE.02": "20261123", "B.IE.12": "A1|I3" };
const good = (note = "No defects noted."): Cycle[] => [[2020, 1, 0, null, note], [2022, 1, 0, null, note], [2024, 1, 0, null, note]];

// Today's route: four bridges, three past inspections per part, so the visit report has a trend to read.
const route: Bridge[] = [
  { id: "33-0142", name: "Story Rd over Coyote Creek", owner: "City-owned", routeOrder: 1, status: "today",
    elements: [
      { id: "12", totalQty: 4200, past: good("No cracking noted.") },
      { id: "215", totalQty: 120, past: [[2020, 1, 0, null, "Sounded, no defects."], [2022, 2, 12, "1130", "Vertical cracks at abutment 1, hairline."], [2024, 2, 20, "1130", "Vertical cracks at abutment 1, about 0.02 in, longer than 2022."]] },
      { id: "300", totalQty: 88, past: [[2020, 1, 0, null, "Seal intact."], [2022, 2, 40, "2310", "Minor dripping at north joint."], [2024, 2, 88, "2310", "Minor dripping at both joints."]] },
      { id: "310", totalQty: 8, past: [[2020, 1, 0, null, "Pads in good condition."], [2022, 1, 0, null, "Pads in good condition."], [2024, 1, 0, null, "Pads in good condition, some staining below the north joint."]] },
    ],
    demoNotes: [{ elementId: "12", note: "unsealed map cracking span 2 near north joint, about 40 sf" }, { elementId: "12", note: "unsealed map cracking span 2 near north joint, about 40 sf, widest 0.02 in" }] },
  { id: "33-0177", name: "Lincoln Ave over Caltrain", owner: "City-owned", routeOrder: 2, status: "today",
    elements: [
      { id: "12", totalQty: 6400, past: [[2020, 1, 0, null, "No defects."], [2022, 2, 60, "1080", "One sound patch in span 1."], [2024, 2, 120, "1080", "Two sound patches in span 1."]] },
      { id: "107", totalQty: 960, past: [[2020, 1, 0, null, "Paint in good condition."], [2022, 2, 6, "1000", "Freckled rust at bearing area, girder 3."], [2024, 2, 12, "1000", "Freckled rust at bearing areas, girders 2 and 3."]] },
      { id: "310", totalQty: 12, past: good("Pads in good condition.") },
      { id: "205", totalQty: 6, past: good() },
    ],
    demoNotes: [{ elementId: "107", note: "rust bleeding at bearing, some section loss at bottom flange, girder 3 span 2" }] },
  { id: "33-0201", name: "Bascom Ave over I-280", owner: "State-owned", routeOrder: 3, status: "today", recordBlank: ["B.C.08"],
    elements: [
      { id: "12", totalQty: 9800, past: [[2020, 2, 120, "1130", "Transverse cracks, spans 2-3."], [2022, 2, 220, "1130", "Transverse cracks 0.016 in, spans 2-3."], [2024, 2, 300, "1130", "Transverse cracks 0.02 in, spans 2-3."]] },
      { id: "109", totalQty: 1400, past: good() },
      { id: "301", totalQty: 120, past: [[2020, 1, 0, null, "Seal intact."], [2022, 2, 60, "2350", "Some debris."], [2024, 2, 120, "2350", "Joint partly filled with debris."]] },
      { id: "234", totalQty: 180, past: good() },
    ] },
  { id: "33-0233", name: "Almaden Rd over Guadalupe River", owner: "County-owned", routeOrder: 4, status: "today",
    elements: [
      { id: "38", totalQty: 2600, past: [[2020, 1, 0, null, "No defects."], [2022, 2, 20, "1120", "Efflorescence at span 1 soffit."], [2024, 2, 40, "1120", "Efflorescence at span 1 soffit, no rust staining."]] },
      { id: "215", totalQty: 90, past: good("Sounded, no delaminations.") },
      { id: "331", totalQty: 240, past: [[2020, 1, 0, null, "No defects."], [2022, 1, 0, null, "No defects."], [2024, 2, 6, "1080", "Small spall at east parapet."]] },
    ] },
];

// Visits already done this cycle. Notes are the field note the phone rated; the visit report is worked out in code (labelled).
const done: Bridge[] = [
  { id: "33-0310", name: "Tully Rd over Coyote Creek", owner: "City-owned", routeOrder: 10, status: "synced", elements: [
    { id: "12", totalQty: 3600, past: [[2020, 1, 0, null, "No defects."], [2022, 2, 30, "1130", "Map cracking span 1."], [2024, 2, 60, "1130", "Map cracking span 1, 0.016 in."]], note: "map cracking span 1 and 2, 110 sf, widest 0.03 in", cs: 2 },
    { id: "300", totalQty: 72, past: [[2020, 2, 20, "2310", "Minor dripping."], [2022, 2, 48, "2310", "Dripping at both ends."], [2024, 3, 72, "2310", "Seal torn at east end, water through."]], note: "strip seal torn full length east joint, water running through, 72 ft", cs: 3 },
    { id: "310", totalQty: 8, past: [[2020, 1, 0, null, "Good."], [2022, 1, 0, null, "Good."], [2024, 2, 2, "1000", "Rust staining on two bearing plates below east joint."]], note: "rust on bearing plates east end, 4 each, no section loss", cs: 2 } ] },
  { id: "33-0315", name: "Capitol Expwy over Silver Creek", owner: "County-owned", routeOrder: 11, status: "synced", elements: [
    { id: "12", totalQty: 8200, past: good(), note: "no defects noted, deck sounded spans 1 to 4" },
    { id: "109", totalQty: 1900, past: good(), note: "no defects noted" },
    { id: "215", totalQty: 140, past: [[2020, 2, 10, "1130", "Hairline cracks."], [2022, 2, 10, "1130", "Hairline cracks, unchanged."], [2024, 2, 12, "1130", "Hairline cracks, unchanged."]], note: "vertical cracks at abutment 2, 0.02 in, 12 ft, unchanged" } ] },
  { id: "33-0322", name: "Hamilton Ave over Los Gatos Creek", owner: "City-owned", routeOrder: 12, status: "synced", elements: [
    { id: "107", totalQty: 1100, past: [[2020, 2, 10, "1000", "Freckled rust."], [2022, 2, 30, "1000", "Freckled rust at bearings."], [2024, 3, 12, "1000", "Section loss at girder 2 bottom flange."]], note: "section loss at bearing, girder 2 bottom flange, 12 ft, remaining thickness 0.4 in", cs: 3 },
    { id: "311", totalQty: 10, past: [[2020, 1, 0, null, "Good."], [2022, 2, 2, "1000", "Rust at rocker."], [2024, 2, 4, "1000", "Rust at rockers."]], note: "rockers rusted, 6 each, still free to move" },
    { id: "12", totalQty: 5200, past: good(), note: "no defects noted" } ] },
  { id: "33-0330", name: "Curtner Ave over Guadalupe River", owner: "City-owned", routeOrder: 13, status: "synced", elements: [
    { id: "38", totalQty: 1800, past: good(), note: "efflorescence at span 1 soffit, no rust staining, 10 sf" },
    { id: "331", totalQty: 160, past: good(), note: "no defects noted" } ] },
  { id: "33-0338", name: "Julian St over Caltrain", owner: "City-owned", routeOrder: 14, status: "synced", elements: [
    { id: "12", totalQty: 7400, past: [[2020, 2, 200, "1080", "Spalls span 2."], [2022, 3, 260, "1080", "Spalls with exposed rebar span 2."], [2024, 3, 340, "1080", "Spalls with exposed rebar spans 2-3."]], note: "spalls with exposed rebar spans 2 and 3, 420 sf, rebar section loss visible", cs: 4 },
    { id: "234", totalQty: 220, past: [[2020, 1, 0, null, "Good."], [2022, 2, 8, "1080", "Small spall."], [2024, 2, 14, "1080", "Spalls at pier 2 cap."]], note: "spalls at pier 2 cap, 18 ft, no exposed rebar", cs: 2 },
    { id: "301", totalQty: 140, past: [[2020, 2, 40, "2350", "Debris."], [2022, 2, 80, "2350", "Debris, some leaking."], [2024, 3, 140, "2350", "Seal failed, leaking onto pier 2."]], note: "pourable seal failed full length, leaking onto pier 2 cap, 140 ft", cs: 3 } ] },
  { id: "33-0341", name: "Camden Ave over SR 85", owner: "State-owned", routeOrder: 15, status: "synced", elements: [
    { id: "12", totalQty: 6000, past: good(), note: "no defects noted, deck sounded" },
    { id: "107", totalQty: 900, past: good("Paint good."), note: "freckled rust at bearing areas girders 1 and 4, 10 ft, no section loss" },
    { id: "310", totalQty: 12, past: good(), note: "bearing pads in good condition, free to move" } ] },
  { id: "33-0346", name: "Hillsdale Ave over Canoas Creek", owner: "City-owned", routeOrder: 16, status: "synced", elements: [
    { id: "38", totalQty: 2200, past: [[2020, 1, 0, null, "Good."], [2022, 2, 30, "1120", "Efflorescence."], [2024, 2, 30, "1120", "Efflorescence, unchanged."]], note: "efflorescence at span 2 soffit, no rust staining, 30 sf, unchanged" },
    { id: "215", totalQty: 70, past: good("Sounded, no defects."), note: "sounded both faces, no delaminations" } ] },
  { id: "33-0352", name: "Montague Expwy over Guadalupe River", owner: "County-owned", routeOrder: 17, status: "synced", elements: [
    { id: "107", totalQty: 2400, fractureCritical: true, past: [[2020, 1, 0, null, "Good."], [2022, 2, 20, "1000", "Rust at splice."], [2024, 2, 30, "1000", "Rust at splice plates, girder 1."]], note: "rust at splice plates girder 1, 40 ft, no section loss, crack checked none" },
    { id: "12", totalQty: 11000, past: good(), note: "no defects noted" },
    { id: "300", totalQty: 120, past: good("Seal intact."), note: "minor dripping at joint 1, 60 ft" } ] },
  { id: "33-0360", name: "Branham Ln over Ross Creek", owner: "City-owned", routeOrder: 18, status: "signed", elements: [
    { id: "38", totalQty: 1500, past: good(), note: "no defects noted" },
    { id: "331", totalQty: 120, past: good(), note: "no defects noted" } ] },
  { id: "33-0364", name: "Senter Rd over UP rail line", owner: "City-owned", routeOrder: 19, status: "signed", elements: [
    { id: "12", totalQty: 4800, past: [[2020, 1, 0, null, "Good."], [2022, 1, 0, null, "Good."], [2024, 2, 20, "1130", "Map cracking span 1."]], note: "map cracking span 1, 30 sf, widest 0.02 in" },
    { id: "109", totalQty: 1200, past: good(), note: "no defects noted" } ] },
  { id: "33-0371", name: "Gold St over Alviso Slough", owner: "County-owned", routeOrder: 20, status: "signed", elements: [
    { id: "205", totalQty: 8, past: [[2020, 2, 1, "1080", "Spall at column 3."], [2022, 2, 1, "1080", "Spall at column 3, unchanged."], [2024, 2, 2, "1080", "Spalls at columns 3 and 4."]], note: "spalls at columns 3 and 4, 2 each, no exposed rebar" },
    { id: "234", totalQty: 160, past: good(), note: "no defects noted" } ] },
  { id: "33-0377", name: "Blossom Hill Rd over Coyote Creek", owner: "City-owned", routeOrder: 21, status: "signed", elements: [
    { id: "38", totalQty: 1300, past: good(), note: "no defects noted" } ] },
];
const scheduled: Bridge[] = [
  { id: "33-0250", name: "Willow St over Guadalupe River", owner: "City-owned", routeOrder: 5, status: "scheduled", elements: [{ id: "12", totalQty: 3100, past: [[2020, 1, 0, null, "Good."], [2022, 2, 30, "1130", "Map cracking span 1."], [2024, 2, 60, "1130", "Map cracking span 1."]] }] },
  { id: "33-0255", name: "Quimby Rd over Thompson Creek", owner: "City-owned", routeOrder: 6, status: "scheduled", elements: [{ id: "38", totalQty: 1900, past: good() }, { id: "215", totalQty: 80, past: good() }] },
  { id: "33-0262", name: "Skyport Dr over SR 87", owner: "State-owned", routeOrder: 7, status: "scheduled", elements: [{ id: "12", totalQty: 12000, past: good() }, { id: "107", totalQty: 2200, past: [[2020, 1, 0, null, "Good."], [2022, 1, 0, null, "Good."], [2024, 2, 10, "1000", "Freckled rust."]] }] },
];

put(ORG, { name: "District 4, San Jose (demo: real places, invented structures and ratings)", open: true });
put(`${ORG}/overrides/o-215`, { elementId: "215", text: "District 4: sound every abutment face with a hammer and record delaminated area in sf.", author: "district bridge engineer (demo)" });

let t = Date.parse("2026-11-17T14:00:00.000Z");
const ts = () => new Date((t += 37 * 60 * 1000)).toISOString();
const unitOf = (id: string) => compileCard("bridge", { structureId: "", bridgeName: "", elementId: id, totalQty: 0, fractureCritical: false, last: null, overrides: [] }).element.unit;
const SEED = "seed (worked out in code, not a model)";

for (const b of [...route, ...scheduled, ...done]) {
  const record = { ...FULL_RECORD, ...Object.fromEntries((b.recordBlank ?? []).map((k) => [k, ""])) };
  put(`${ORG}/bridges/${b.id}`, {
    name: b.name, owner: b.owner, routeOrder: b.routeOrder, status: b.status === "signed" ? "synced" : b.status, pack: "bridge",
    elements: b.elements.map((e) => ({ id: e.id, totalQty: e.totalQty, fractureCritical: !!e.fractureCritical })), record,
    ...(b.demoNotes ? { demoNotes: b.demoNotes } : {}),
  });
  for (const e of b.elements) for (const [year, cs, qty, defect, note] of e.past) put(`${ORG}/bridges/${b.id}/history/${e.id}-${year}`, { elementId: e.id, year, cs, qty, defect, note });
  if (b.status === "today" || b.status === "scheduled") continue;

  const iid = `seed-${b.id}`;
  const startedAt = ts();
  const calls: { elementId: string; cs: number | null; q: number | null; note: string; defect: string | null; changeExplained: boolean }[] = [];
  for (const e of b.elements) {
    const [year, cs, qty, defect, lnote] = e.past[e.past.length - 1];
    const card = compileCard("bridge", { structureId: b.id, bridgeName: b.name, elementId: e.id, totalQty: e.totalQty, fractureCritical: !!e.fractureCritical, last: { year, cs, qty, defect, note: lnote }, overrides: [] });
    const note = e.note ?? "no defects noted";
    const model = parseCall(JSON.stringify(mockCall(buildCallPrompt(card, note).text, note))).call;
    const r0 = callElement(card, note, model, []);
    // The inspector's rating for the seed note, where the keyword mock reads it lower (labelled seed data either way).
    const r = e.cs && e.cs !== r0.cs ? { ...r0, cs: e.cs } : r0;
    put(`${ORG}/inspections/${iid}/calls/${iid}-${e.id}`, {
      structureId: b.id, elementId: e.id, pack: "bridge", note, defect: r.defect, cs: r.cs, q: r.q, unit: r.unit, location: r.location,
      attachments: [], label: r.confidence.label, missing: r.checklist.filter((c) => !c.present).map((c) => c.id),
      source: "MOCK", modelId: SEED, edited: false, rev: 0, createdAt: ts(),
    });
    calls.push({ elementId: e.id, cs: r.cs, q: r.q, note, defect: r.defect, changeExplained: true });
  }
  const issues = recordCheck("bridge", { elements: b.elements.map((e) => ({ id: e.id, totalQty: e.totalQty, unit: unitOf(e.id), lastCs: e.past[e.past.length - 1]?.[1] ?? null })), calls, record });
  const history = b.elements.flatMap((e) => e.past.map(([year, cs, qty, defect, note]) => ({ elementId: e.id, year, cs, qty, defect, note })));
  const report = draftVisit("bridge", calls, history, issues);
  const syncedAt = ts();
  put(`${ORG}/inspections/${iid}`, { structureId: b.id, inspector: "seed", startedAt, syncedAt, doneAt: syncedAt, recordIssues: issues, report, reportBy: { source: "MOCK", modelId: SEED, at: syncedAt } });
  if (b.status === "signed") put(`${ORG}/certifications/${b.id}-${syncedAt.slice(0, 10)}`, { structureId: b.id, inspectionId: iid, by: "seed-manager", at: ts(), calls: calls.length });
}

const seed = { note: "Sample demo data. Every bridge, structure number, inspection, rating and note is invented; the road and waterway names are real San Jose places, used for illustration only. Paths are Firestore document paths. Calls and visit reports are computed by the shared core and labelled as seed data, not model output.", orgId: "district-4", docs };
fs.writeFileSync(path.join(here, "seed.json"), JSON.stringify(seed, null, 1) + "\n");
fs.writeFileSync(path.resolve(here, "../../web/app/public/seed.json"), JSON.stringify({ orgId: seed.orgId, docs }, null, 1) + "\n");
console.log(`seed: ${Object.keys(docs).length} docs, ${route.length + done.length + scheduled.length} bridges`);
