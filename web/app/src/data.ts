// Load district data: live Firestore (district engineer view, role manager in the rules) when configured, else the bundled seed. Writes nothing in seed mode.
import type { FirebaseApp } from "firebase/app";
import { LIVE, getProvider } from "./ai";
import { fromSeed, getState, setState, type State } from "./store";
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

/** One load at a time: a second caller (React StrictMode, a quick Retry) shares it; after a failure the next call starts fresh.
 *  full = false (the phone at /try): resolves as soon as the phone's bridges are in; the dashboard archive joins in the background.
 *  full = true (dashboard, bridge report): resolves once the archive is in too. Neither waits on Firestore: the bundled district
 *  shows first, and the live district replaces it when it arrives, unless the person has already rated, sent or signed something. */
let inflight: Promise<void> | null = null;
let archiveP: Promise<void> | null = null;
export function loadDistrict(full = true): Promise<void> {
  inflight ??= load().finally(() => { inflight = null; });
  return full ? inflight.then(() => archiveP ?? undefined) : inflight;
}
let loaded = false;
async function load(): Promise<void> {
  if (loaded) return;
  const archive = loadArchive();
  const base = await within(loadSeed(), 15000, "the demo district");
  setState(() => ({ ...fromSeed(base), source: LIVE ? "seed (live loading)" : "seed" }));
  loaded = true;
  archiveP = archive.then((docs) => {
    placeAll(docs);
    // Add the archive bridges to what is on screen, without touching anything the person has done since.
    const extra = fromSeed({ orgId: base.orgId, docs });
    setState((s) => {
      const have = new Set(s.bridges.map((b) => b.id));
      const add = new Set(extra.bridges.filter((b) => !have.has(b.id)).map((b) => b.id));
      const mine = <T extends { structureId: string }>(xs: T[]) => xs.filter((x) => add.has(x.structureId));
      return { ...s, bridges: [...s.bridges, ...extra.bridges.filter((b) => add.has(b.id))].sort((a, b) => a.routeOrder - b.routeOrder),
        history: [...s.history, ...mine(extra.history)], visits: [...s.visits, ...mine(extra.visits)], calls: [...s.calls, ...mine(extra.calls)], signoffs: [...s.signoffs, ...mine(extra.signoffs)] };
    });
    if (LIVE) void refreshLive(base, docs);
  });
}
/** The live district, in the background. It replaces the bundled one only while nothing has been rated, sent or signed here. */
async function refreshLive(base: { orgId: string; docs: Record<string, unknown> }, archive: Record<string, unknown>) {
  const shown = getState();
  try {
    const s = await within(loadLive(base, archive), LIVE_MS, "loading the live district");
    const now = getState();
    if (now.calls === shown.calls && now.visits === shown.visits && now.signoffs === shown.signoffs && now.notified === shown.notified) setState(() => ({ ...s, online: now.online, source: "live Firestore" }));
    else console.warn("ProofWalk: live district arrived after you started; keeping the bundled demo district for this session.");
  } catch (e) {
    console.warn("ProofWalk: live district unavailable, showing the bundled demo district:", (e as Error).message);
    setState((s) => ({ ...s, source: `seed (live load failed: ${(e as Error).message})` }));
  }
}

async function loadLive(seed: { orgId: string; docs: Record<string, unknown> }, archiveDocs: Record<string, unknown>): Promise<State> {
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
    return s;
  }
}
