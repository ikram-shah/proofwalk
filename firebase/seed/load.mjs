// Load seed/seed.json into the Firestore emulator with rules disabled (admin-style), for import/export.
// Run inside: npx firebase emulators:exec --only firestore --export-on-exit=seed/emulator-data "node seed/load.mjs"
import fs from "node:fs";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc } from "firebase/firestore";
const seed = JSON.parse(fs.readFileSync(new URL("./seed.json", import.meta.url), "utf8"));
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080").split(":");
const env = await initializeTestEnvironment({ projectId: "demo-elementcall", firestore: { host, port: Number(port) } });
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  for (const [path, data] of Object.entries(seed.docs)) await setDoc(doc(db, path), data);
});
console.log(`seeded ${Object.keys(seed.docs).length} docs`);
await env.cleanup();
