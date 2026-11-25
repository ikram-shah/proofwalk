// Load district data: live Firestore (manager view) when configured, else the bundled seed. Writes nothing in seed mode.
import type { FirebaseApp } from "firebase/app";
import { LIVE, getProvider } from "./ai";
import { fromSeed, setState, type State } from "./store";

/** The bundled demo district. Fails loudly on a missing or malformed file instead of rendering an empty district. */
async function loadSeed(): Promise<{ orgId: string; docs: Record<string, unknown> }> {
  const r = await fetch("/seed.json");
  if (!r.ok) throw new Error(`seed.json: HTTP ${r.status}`);
  const seed: unknown = await r.json();
  const s = seed as { orgId?: unknown; docs?: unknown };
  if (typeof s?.orgId !== "string" || typeof s.docs !== "object" || s.docs === null || Array.isArray(s.docs)) throw new Error("seed.json: expected { orgId, docs }");
  return s as { orgId: string; docs: Record<string, unknown> };
}

export async function loadDistrict(): Promise<void> {
  const seed = await loadSeed();
  if (!LIVE) { setState(() => fromSeed(seed)); return; }
  try {
    const { app } = await getProvider();
    const { getAuth, signInAnonymously } = await import("firebase/auth");
    const { getFirestore, collection, doc, getDoc, getDocs, setDoc } = await import("firebase/firestore");
    const auth = getAuth(app as FirebaseApp); const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
    const db = getFirestore(app as FirebaseApp); const org = seed.orgId;
    const me = doc(db, `orgs/${org}/members/${user.uid}`);
    // Non-members can't read their own member doc, so a failed read means "not joined yet": join, then read as a member.
    const joined = await getDoc(me).then((d) => d.exists(), () => false);
    if (!joined) await setDoc(me, { role: "manager", joinedAt: Date.now() });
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
    const s: State = fromSeed({ orgId: org, docs: Object.fromEntries(Object.entries(docs).filter(([p]) => p.startsWith(`orgs/${org}/`))) });
    setState(() => ({ ...s, source: "live Firestore" }));
  } catch (e) {
    setState(() => ({ ...fromSeed(seed), source: `seed (live load failed: ${(e as Error).message})` }));
  }
}
