// Builds firebase/seed/seed.json (and web/app/public/seed.json) from a small hand-written description.
// Run: npx vite-node firebase/seed/build.ts   (deterministic; calls are computed with the shared core, labelled as seed data)
// Every bridge, structure number, place name and note below is invented for the demo.
import fs from "node:fs";
import path from "node:path";
import { compileCard, callElement, parseCall, buildCallPrompt, mockCall, recordCheck, type LastCycle } from "../../web/core/src";

const ORG = "orgs/district-4";
const here = path.dirname(new URL(import.meta.url).pathname);
const docs: Record<string, unknown> = {};
const put = (p: string, d: unknown) => { docs[p] = d; };

type El = { id: string; totalQty: number; fractureCritical?: boolean; last?: Omit<LastCycle, "year"> & { year?: number } };
type Bridge = { id: string; name: string; owner: string; routeOrder: number; status: "today" | "synced" | "scheduled"; elements: El[]; recordBlank?: string[]; demoNotes?: { elementId: string; note: string }[] };

const FULL_RECORD = { "B.SP.09": "1", "B.C.01": "6", "B.C.02": "6", "B.C.03": "7", "B.C.07": "7", "B.C.08": "6", "B.IE.01": "2", "B.IE.02": "20261123", "B.IE.12": "A1|I3" };
const L = (cs: number, qty: number, defect: string | null, note: string) => ({ cs, qty, defect, note });

const route: Bridge[] = [
  { id: "33-0142", name: "County Rd 18 over Mill Creek", owner: "County", routeOrder: 1, status: "today",
    elements: [
      { id: "12", totalQty: 4200, last: L(1, 0, null, "No cracking noted.") },
      { id: "215", totalQty: 120, last: L(2, 20, "1130", "Vertical cracks at abutment 1, about 0.02 in, same as 2022.") },
      { id: "300", totalQty: 88, last: L(2, 88, "2310", "Minor dripping at both joints.") },
      { id: "310", totalQty: 8, last: L(1, 0, null, "Pads in good condition.") },
    ],
    demoNotes: [{ elementId: "12", note: "unsealed map cracking span 2 near north joint, about 40 sf" }, { elementId: "12", note: "unsealed map cracking span 2 near north joint, about 40 sf, widest 0.02 in" }] },
  { id: "33-0177", name: "SR 9 over Rail Line", owner: "State", routeOrder: 2, status: "today",
    elements: [
      { id: "12", totalQty: 6400, last: L(2, 120, "1080", "Two sound patches in span 1.") },
      { id: "107", totalQty: 960, last: L(2, 12, "1000", "Freckled rust at bearing areas, girders 2 and 3.") },
      { id: "310", totalQty: 12, last: L(1, 0, null, "Pads in good condition.") },
      { id: "205", totalQty: 6, last: L(1, 0, null, "No defects.") },
    ],
    demoNotes: [{ elementId: "107", note: "rust bleeding at bearing, some section loss at bottom flange, girder 3 span 2" }] },
  { id: "33-0201", name: "Elm St over I-80", owner: "State", routeOrder: 3, status: "today", recordBlank: ["B.C.08"],
    elements: [
      { id: "12", totalQty: 9800, last: L(2, 300, "1130", "Transverse cracks 0.02 in, spans 2-3.") },
      { id: "109", totalQty: 1400, last: L(1, 0, null, "No defects.") },
      { id: "301", totalQty: 120, last: L(2, 120, "2350", "Joint partly filled with debris.") },
      { id: "234", totalQty: 180, last: L(1, 0, null, "No defects.") },
    ] },
  { id: "33-0233", name: "River Rd over Bear Creek", owner: "County", routeOrder: 4, status: "today",
    elements: [
      { id: "38", totalQty: 2600, last: L(2, 40, "1120", "Efflorescence at span 1 soffit, no rust staining.") },
      { id: "215", totalQty: 90, last: L(1, 0, null, "Sounded, no delaminations.") },
      { id: "331", totalQty: 240, last: L(2, 6, "1080", "Small spall at east parapet.") },
    ] },
];

// Synced earlier this week: realistic, complete notes so the queue has a believable base. One disagreement on 33-1008.
const bank: Record<string, string[]> = {
  "12": ["map cracking span 1, 30 sf, widest 0.02 in, close up photo with scale", "no defects noted span 1 to 3, deck sounded"],
  "38": ["efflorescence at span 2 soffit, no rust staining, 15 sf"],
  "107": ["freckled rust at bearing areas girders 1 and 4, 10 ft, no section loss"],
  "215": ["vertical cracks at abutment 2, 0.02 in, 12 ft, photo with scale"],
  "300": ["minor dripping at joint 1, 60 ft"],
  "310": ["bearing pads in good condition, free to move"],
};
const synced: Bridge[] = Array.from({ length: 36 }, (_, i) => {
  const n = 1001 + i;
  const els: El[] = [{ id: i % 3 === 0 ? "38" : "12", totalQty: 2000 + 200 * (i % 7), last: L(1, 0, null, "No defects.") }, { id: "215", totalQty: 80 + 10 * (i % 4), last: L(2, 12, "1130", "Vertical cracks, about 0.02 in.") }];
  if (i % 2 === 0) els.push({ id: "300", totalQty: 60, last: L(2, 60, "2310", "Minor dripping.") });
  if (n === 1008) els.push({ id: "107", totalQty: 720, last: L(2, 8, "1000", "Freckled rust at bearings.") });
  return { id: `33-${n}`, name: `Bridge 33-${n}`, owner: i % 3 ? "County" : "State", routeOrder: 100 + i, status: "synced" as const, elements: els };
});
const scheduled: Bridge = { id: "33-0250", name: "Mill Rd over Fox Run", owner: "County", routeOrder: 5, status: "scheduled", elements: [{ id: "12", totalQty: 3100, last: L(2, 60, "1130", "Map cracking span 1.") }] };

const year = 2024;
put(ORG, { name: "District 4 (demo)", open: true });
put(`${ORG}/overrides/o-215`, { elementId: "215", text: "District 4: sound every abutment face with a hammer and record delaminated area in sf.", author: "district bridge engineer (demo)" });

let t = Date.parse("2026-11-17T14:00:00.000Z");
const ts = () => new Date((t += 37 * 60 * 1000)).toISOString();

for (const b of [...route, scheduled, ...synced]) {
  const record = { ...FULL_RECORD, ...Object.fromEntries((b.recordBlank ?? []).map((k) => [k, ""])) };
  put(`${ORG}/bridges/${b.id}`, {
    name: b.name, owner: b.owner, routeOrder: b.routeOrder, status: b.status, pack: "bridge",
    elements: b.elements.map((e) => ({ id: e.id, totalQty: e.totalQty, fractureCritical: !!e.fractureCritical })), record,
    ...(b.demoNotes ? { demoNotes: b.demoNotes } : {}),
  });
  for (const e of b.elements) if (e.last) put(`${ORG}/bridges/${b.id}/history/${e.id}-${year}`, { elementId: e.id, year, ...e.last });
  if (b.status !== "synced") continue;

  const iid = `seed-${b.id}`;
  const startedAt = ts();
  const calls: { elementId: string; cs: number | null; q: number | null; changeExplained: boolean }[] = [];
  b.elements.forEach((e, k) => {
    const card = compileCard("bridge", { structureId: b.id, bridgeName: b.name, elementId: e.id, totalQty: e.totalQty, fractureCritical: !!e.fractureCritical, last: e.last ? { year, ...e.last } : null, overrides: [] });
    let note = (bank[e.id] ?? ["no defects noted"])[(Number(b.id.slice(3)) + k) % (bank[e.id]?.length ?? 1)];
    let model = parseCall(JSON.stringify(mockCall(buildCallPrompt(card, note).text, note))).call;
    let recheck = { v: "AGREE", d: null as string | null, cs: null as number | null, q: null, reason: "Seed data: the photo and note support the field call.", used: ["note", "photo", "manual"] };
    if (b.id === "33-1008" && e.id === "107") {
      // Field call entered as CS1 by hand (Edit), the photo shows pack rust: the cloud disagrees.
      note = "section loss at bearing, girder 2, 4 ft, photo with scale";
      model = { d: "1000", cs: 1, q: 4, m: [] };
      recheck = { v: "DISAGREE", d: "1000", cs: 3, q: null, reason: "Seed data: the note says section loss at the bearing and the photo shows pack rust; CS3 fits, field call is CS1.", used: ["note", "photo", "manual"] };
    }
    const r = callElement(card, note, model, ["photo", "scale"]);
    const cs = b.id === "33-1008" && e.id === "107" ? 1 : r.cs;
    const cid = `${iid}-${e.id}`;
    put(`${ORG}/inspections/${iid}/calls/${cid}`, {
      structureId: b.id, elementId: e.id, pack: "bridge", note, defect: r.defect, cs, q: r.q, unit: r.unit, location: r.location,
      photo: true, attachments: ["photo", "scale"], label: r.confidence.label, missing: r.checklist.filter((c) => !c.present).map((c) => c.id),
      source: "MOCK", modelId: "seed (illustrative, not a model)", edited: cs !== r.cs, rev: 0, createdAt: ts(),
    });
    put(`${ORG}/inspections/${iid}/calls/${cid}/rechecks/r1`, { ...recheck, baseRev: 0, modelId: "seed (illustrative, not a model)", createdAt: ts() });
    calls.push({ elementId: e.id, cs, q: r.q, changeExplained: true });
  });
  const issues = recordCheck("bridge", { elements: b.elements.map((e) => ({ id: e.id, totalQty: e.totalQty, unit: compileCard("bridge", { structureId: "", bridgeName: "", elementId: e.id, totalQty: 0, fractureCritical: false, last: null, overrides: [] }).element.unit, lastCs: e.last?.cs ?? null })), calls, record });
  put(`${ORG}/inspections/${iid}`, { structureId: b.id, inspector: "seed", startedAt, syncedAt: ts(), recordIssues: issues, narrative: "Seed data: illustrative inspection." });
}

const seed = { note: "Invented demo data. Every bridge, structure number, place and note is fictional. Paths are Firestore document paths. Synced calls are computed by the shared core and labelled as seed data, not model output.", orgId: "district-4", docs };
fs.writeFileSync(path.join(here, "seed.json"), JSON.stringify(seed, null, 1) + "\n");
fs.writeFileSync(path.resolve(here, "../../web/app/public/seed.json"), JSON.stringify({ orgId: seed.orgId, docs }, null, 1) + "\n");
console.log(`seed: ${Object.keys(docs).length} docs`);
