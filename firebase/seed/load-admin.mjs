// Load seed.json into a real Firebase project with the Admin SDK (HUMAN_TODO E-H3). Never run by the build session.
// npm i --no-save firebase-admin@13 && GOOGLE_APPLICATION_CREDENTIALS=<key.json> node firebase/seed/load-admin.mjs
import fs from "node:fs";
const { initializeApp, applicationDefault } = await import("firebase-admin/app");
const { getFirestore } = await import("firebase-admin/firestore");
const seed = JSON.parse(fs.readFileSync(new URL("./seed.json", import.meta.url), "utf8"));
initializeApp({ credential: applicationDefault() });
const db = getFirestore();
let batch = db.batch(), n = 0;
for (const [path, data] of Object.entries(seed.docs)) {
  batch.set(db.doc(path), data);
  if (++n % 400 === 0) { await batch.commit(); batch = db.batch(); }
}
await batch.commit();
console.log(`loaded ${n} docs into ${seed.orgId}`);
