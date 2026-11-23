// Seed the running Firestore emulator and export it in emulator import format via the emulator's own export endpoint.
// Run: npx firebase emulators:exec --only firestore --project demo-elementcall "node seed/export.mjs"
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
const here = path.dirname(new URL(import.meta.url).pathname);
execFileSync("node", [path.join(here, "load.mjs")], { stdio: "inherit" });
const out = path.join(here, "emulator-data");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const host = process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080";
const res = await fetch(`http://${host}/emulator/v1/projects/demo-elementcall:export`, {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ database: "projects/demo-elementcall/databases/(default)", export_directory: out, export_name: "firestore_export" }),
});
if (!res.ok) { console.error("export failed", res.status, await res.text()); process.exit(1); }
fs.writeFileSync(path.join(out, "firebase-export-metadata.json"), JSON.stringify({
  version: "15", firestore: { version: "1.22.0", path: "firestore_export", metadata_file: "firestore_export/firestore_export.overall_export_metadata" },
}, null, 2) + "\n");
console.log("exported to", out);
