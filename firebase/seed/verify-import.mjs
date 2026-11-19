// Verify the emulator-data import: run under `emulators:exec --import=seed/emulator-data`.
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs } from "firebase/firestore";
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080").split(":");
const env = await initializeTestEnvironment({ projectId: "demo-riserscribe", firestore: { host, port: Number(port) } });
let ok = false;
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  const b7 = await getDoc(doc(db, "orgs/demo-org/buildings/b7"));
  const hist = await getDocs(collection(db, "orgs/demo-org/buildings/b7/history"));
  ok = b7.exists() && b7.data().alias === "Building 7, Harbor Commons" && hist.size === 3;
  console.log(`import check: building=${b7.exists()} history=${hist.size}`);
});
await env.cleanup();
process.exit(ok ? 0 : 1);
