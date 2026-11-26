// Load district data: live Firestore (district engineer view, role manager in the rules) when configured, else the bundled seed. Writes nothing in seed mode.
import type { FirebaseApp } from "firebase/app";
import { LIVE, getProvider } from "./ai";
import { fromSeed, setState, type State } from "./store";
import { POINTS } from "./places";

/** The bundled demo district. Fails loudly on a missing or malformed file instead of rendering an empty district. */
async function loadSeed(): Promise<{ orgId: string; docs: Record<string, unknown> }> {
  const r = await fetch("/seed.json");
  if (!r.ok) throw new Error(`seed.json: HTTP ${r.status}`);
  const seed: unknown = await r.json();
  const s = seed as { orgId?: unknown; docs?: unknown };
  if (typeof s?.orgId !== "string" || typeof s.docs !== "object" || s.docs === null || Array.isArray(s.docs)) throw new Error("seed.json: expected { orgId, docs }");
  return s as { orgId: string; docs: Record<string, unknown> };
}

/** The rest of the demo district for the dashboard (web only; the phone's seed.json is shared with the iPhone app). Optional: missing means 19 bridges. */
async function loadArchive(): Promise<Record<string, unknown>> {
  try { const r = await fetch("/district-archive.json"); if (!r.ok) return {}; const a = await r.json(); return a?.docs && typeof a.docs === "object" ? a.docs : {}; }
  catch (e) { console.warn("ProofWalk: district archive not loaded:", (e as Error).message); return {}; }
}
/** Map points for archive bridges come with the data. */
function placeAll(docs: Record<string, unknown>) {
  for (const [p, d] of Object.entries(docs)) { const at = (d as { at?: unknown }).at; const k = p.split("/"); if (k.length === 4 && k[2] === "bridges" && Array.isArray(at)) POINTS[k[3]] ??= at as [number, number]; }
}

/** Rejects after ms with a plain message, so a stalled sign-in or read never leaves the page waiting. */
const within = <T,>(p: Promise<T>, ms: number, what: string) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error(`${what} took longer than ${ms / 1000} s`)), ms))]);
const LIVE_MS = 12000;

/** One load at a time: a second caller (React StrictMode, a quick Retry) shares it; after a failure the next call starts fresh. */
let inflight: Promise<void> | null = null;
export function loadDistrict(): Promise<void> {
  inflight ??= load().finally(() => { inflight = null; });
  return inflight;
}
let loaded = false;
async function load(): Promise<void> {
  if (loaded) return;
  const [base, archive] = await Promise.all([within(loadSeed(), 15000, "the demo district"), loadArchive()]);
  placeAll(archive);
  const seed = { orgId: base.orgId, docs: { ...archive, ...base.docs } };
  if (!LIVE) { setState(() => fromSeed(seed)); loaded = true; return; }
  const run = { late: false };
  try { await within(loadLive(base, archive, run), LIVE_MS, "loading the live district"); }
  catch (e) {
    run.late = true; // a live read that finishes after this must not replace what the person is already doing
    // Live data failed or stalled (App Check, sign-in, rules, network): show the bundled demo district and say so in the top bar.
    console.warn("ProofWalk: live district unavailable, showing the bundled demo district:", (e as Error).message);
    setState(() => ({ ...fromSeed(seed), source: `seed (live load failed: ${(e as Error).message})` }));
  }
  loaded = true;
}

async function loadLive(seed: { orgId: string; docs: Record<string, unknown> }, archiveDocs: Record<string, unknown>, run: { late: boolean }): Promise<void> {
  {
    const { app } = await getProvider();
    const { getAuth, signInAnonymously } = await import("firebase/auth");
    const { getFirestore, collection, doc, getDoc, getDocs, setDoc } = await import("firebase/firestore");
    const auth = getAuth(app as FirebaseApp); const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
    const db = getFirestore(app as FirebaseApp); const org = seed.orgId;
    const me = doc(db, `orgs/${org}/members/${user.uid}`);
    // Non-members can't read their own member doc, so a failed read means "not joined yet": join, then read as a member.
    const joined = await getDoc(me).then((d) => d.exists(), () => false);
    // Join once. If another tab joined a moment ago the write is refused (members can't rewrite joinedAt); the reads below still work.
    if (!joined) await setDoc(me, { role: "manager", joinedAt: Date.now() }).catch((e) => console.warn("ProofWalk: join skipped:", (e as Error).message));
    const docs: Record<string, unknown> = {};
    const add = (snap: { docs: { ref: { path: string }; data: () => unknown }[] }) => snap.docs.forEach((d) => { docs[d.ref.path] = d.data(); });
    // Walk the org's own paths: the rules match nested paths only, so an unfiltered collection-group query is denied.
    const bridges = await getDocs(collection(db, `orgs/${org}/bridges`)); add(bridges);
    add(await getDocs(collection(db, `orgs/${org}/overrides`)));
    add(await getDocs(collection(db, `orgs/${org}/certifications`)));
    await Promise.all(bridges.docs.map(async (b) => add(await getDocs(collection(db, `${b.ref.path}/history`)))));
    const inspections = await getDocs(collection(db, `orgs/${org}/inspections`));
    add(inspections);
    await Promise.all(inspections.docs.map(async (i) => add(await getDocs(collection(db, `${i.ref.path}/calls`)))));
    // The web-only archive bridges are not in Firestore; they join the live district, which wins on any shared path.
    const s: State = fromSeed({ orgId: org, docs: { ...archiveDocs, ...Object.fromEntries(Object.entries(docs).filter(([p]) => p.startsWith(`orgs/${org}/`))) } });
    if (!run.late) setState(() => ({ ...s, source: "live Firestore" }));
  }
}
