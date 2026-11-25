// Load seed.json into a real Firebase project with the Admin SDK (HUMAN_TODO E-H3). Never run by the build session.
// npm i --no-save firebase-admin@13 && GOOGLE_APPLICATION_CREDENTIALS=<key.json> node firebase/seed/load-admin.mjs
// --replace       also list docs under orgs/<orgId> that are NOT in seed.json (an old seed); prints them, deletes nothing
// --replace --yes delete those docs, then load. Visits made by the phone are deleted too, so run it before recording.
import fs from "node:fs";
const { initializeApp, applicationDefault } = await import("firebase-admin/app");
const { getFirestore } = await import("firebase-admin/firestore");
const seed = JSON.parse(fs.readFileSync(new URL("./seed.json", import.meta.url), "utf8"));
const replace = process.argv.includes("--replace"), yes = process.argv.includes("--yes");
initializeApp({ credential: applicationDefault() });
const db = getFirestore();

if (replace) {
  const keep = new Set(Object.keys(seed.docs)), stale = [];
  const walk = async (ref) => { for (const col of await ref.listCollections()) for (const d of await col.listDocuments()) { if (!keep.has(d.path)) stale.push(d); await walk(d); } };
  await walk(db.doc(`orgs/${seed.orgId}`));
  console.log(`${stale.length} docs under orgs/${seed.orgId} are not in seed.json`);
  for (const d of stale.slice(0, 20)) console.log("  " + d.path);
  if (stale.length > 20) console.log(`  … and ${stale.length - 20} more`);
  if (!yes) { console.log("Dry run. Add --yes to delete them."); process.exit(0); }
  let del = db.batch(), k = 0;
  for (const d of stale) { del.delete(d); if (++k % 400 === 0) { await del.commit(); del = db.batch(); } }
  await del.commit(); console.log(`deleted ${k} docs`);
}

let batch = db.batch(), n = 0;
for (const [path, data] of Object.entries(seed.docs)) {
  batch.set(db.doc(path), data);
  if (++n % 400 === 0) { await batch.commit(); batch = db.batch(); }
}
await batch.commit();
console.log(`loaded ${n} docs into ${seed.orgId}`);
