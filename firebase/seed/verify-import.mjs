// Verify the emulator-data import: run under `emulators:exec --import=seed/emulator-data`.
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs } from "firebase/firestore";
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080").split(":");
const env = await initializeTestEnvironment({ projectId: "demo-elementcall", firestore: { host, port: Number(port) } });
let ok = false;
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  const b = await getDoc(doc(db, "orgs/district-4/bridges/33-0142"));
  const hist = await getDocs(collection(db, "orgs/district-4/bridges/33-0142/history"));
  ok = b.exists() && b.data().name === "County Rd 18 over Mill Creek" && hist.size === 4;
  console.log(`import check: bridge=${b.exists()} history=${hist.size}`);
});
await env.cleanup();
process.exit(ok ? 0 : 1);
