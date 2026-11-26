// Load seed.json into the real Firebase project with the Admin SDK (HUMAN_TODO E-H3). Never run by the build session.
//
// Install once (firebase-admin lives here, not in the root workspaces):
//   npm --prefix firebase/seed ci
//
// Sign in, free, no key file (Application Default Credentials from your own Google account; needs the gcloud CLI):
//   gcloud auth application-default login
//   gcloud auth application-default set-quota-project <your-project-id>
// The Google account must be an Owner or Editor on the Firebase project. The credentials stay in
// ~/.config/gcloud/application_default_credentials.json on your Mac, outside the repo.
// Or a service-account key (Console > Project settings > Service accounts > Generate new private key), kept outside the
// repo and never committed:  export GOOGLE_APPLICATION_CREDENTIALS=~/keys/proofwalk-admin.json
//
// Run (the project id is needed with gcloud sign-in; a key file already names its project):
//   node firebase/seed/load-admin.mjs --project <your-project-id> --replace          list docs not in seed.json, delete nothing
//   node firebase/seed/load-admin.mjs --project <your-project-id> --replace --yes    delete them, then load
//   node firebase/seed/load-admin.mjs --project <your-project-id>                    load only (overwrites seed docs, keeps others)
// --replace --yes also deletes visits made by the phone, so run it before recording.
// --freeze (after loading) sets frozen: true on the demo org, so the Firestore rules refuse every visitor write (visits,
// calls, re-checks); reads keep working. Use it once the video is recorded. --unfreeze turns visitor writes back on.
// GOOGLE_CLOUD_PROJECT=<id> works in place of --project.
import fs from "node:fs";
const { initializeApp, applicationDefault } = await import("firebase-admin/app");
const { getFirestore } = await import("firebase-admin/firestore");
const seed = JSON.parse(fs.readFileSync(new URL("./seed.json", import.meta.url), "utf8"));
const args = process.argv.slice(2);
const replace = args.includes("--replace"), yes = args.includes("--yes");
const projectId = (args.includes("--project") ? args[args.indexOf("--project") + 1] : null) || process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT || undefined;
initializeApp({ credential: applicationDefault(), ...(projectId ? { projectId } : {}) });
const db = getFirestore();
try { await db.doc(`orgs/${seed.orgId}`).get(); }
catch (e) {
  console.error(`Could not reach Firestore${projectId ? ` in ${projectId}` : ""}: ${e.message.split("\n")[0]}`);
  console.error("Sign in with:  gcloud auth application-default login   then pass --project <your-project-id>.");
  console.error("Or point GOOGLE_APPLICATION_CREDENTIALS at a service-account key kept outside the repo.");
  process.exit(1);
}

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
const freeze = args.includes("--freeze") ? true : args.includes("--unfreeze") ? false : null;
if (freeze !== null) {
  await db.doc(`orgs/${seed.orgId}`).set({ frozen: freeze }, { merge: true });
  console.log(freeze ? "demo frozen: visitors can read, nobody can write a visit" : "demo unfrozen: visitors can write their own visits again");
}
