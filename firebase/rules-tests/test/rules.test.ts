import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, test } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, setDoc, updateDoc } from "firebase/firestore";

let env: RulesTestEnvironment;
const ORG = "orgs/demo-org";
const CLOSED = "orgs/closed-org";

beforeAll(async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080").split(":");
  env = await initializeTestEnvironment({
    projectId: "demo-riserscribe",
    firestore: { host, port: Number(port), rules: fs.readFileSync(path.resolve(__dirname, "../../firestore.rules"), "utf8") },
  });
});
afterAll(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, ORG), { name: "Demo", open: true });
    await setDoc(doc(db, CLOSED), { name: "Closed", open: false });
    await setDoc(doc(db, `${ORG}/members/tech1`), { role: "tech", joinedAt: 1 });
    await setDoc(doc(db, `${ORG}/members/senior1`), { role: "senior", joinedAt: 1 });
    await setDoc(doc(db, `${ORG}/buildings/b7`), { alias: "Building 7" });
    await setDoc(doc(db, `${ORG}/buildings/b7/history/h1`), { rule: "NC-ESC-01" });
    await setDoc(doc(db, `${ORG}/inspections/i1`), { buildingId: "b7" });
    await setDoc(doc(db, `${ORG}/inspections/i1/findings/f1`), { rev: 0, finalClass: "noncritical" });
    await setDoc(doc(db, `${CLOSED}/buildings/x`), { alias: "X" });
  });
});

const as = (uid: string | null) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();

describe("orgs and membership", () => {
  test("unauthenticated cannot read anything", async () => {
    await assertFails(getDoc(doc(as(null), ORG)));
    await assertFails(getDoc(doc(as(null), `${ORG}/buildings/b7`)));
  });
  test("signed-in non-member can read an open org doc, not a closed one", async () => {
    await assertSucceeds(getDoc(doc(as("new1"), ORG)));
    await assertFails(getDoc(doc(as("new1"), CLOSED)));
  });
  test("join open org as yourself", async () => {
    await assertSucceeds(setDoc(doc(as("new1"), `${ORG}/members/new1`), { role: "tech", joinedAt: 2 }));
  });
  test("cannot join as someone else, a closed org, a bad role or extra fields", async () => {
    await assertFails(setDoc(doc(as("new1"), `${ORG}/members/other`), { role: "tech", joinedAt: 2 }));
    await assertFails(setDoc(doc(as("new1"), `${CLOSED}/members/new1`), { role: "tech", joinedAt: 2 }));
    await assertFails(setDoc(doc(as("new1"), `${ORG}/members/new1`), { role: "admin", joinedAt: 2 }));
    await assertFails(setDoc(doc(as("new1"), `${ORG}/members/new1`), { role: "tech", joinedAt: 2, x: 1 }));
  });
  test("role toggle on own doc only; no delete", async () => {
    await assertSucceeds(updateDoc(doc(as("tech1"), `${ORG}/members/tech1`), { role: "senior" }));
    await assertFails(updateDoc(doc(as("tech1"), `${ORG}/members/senior1`), { role: "tech" }));
    await assertFails(updateDoc(doc(as("tech1"), `${ORG}/members/tech1`), { joinedAt: 9 }));
    await assertFails(deleteDoc(doc(as("tech1"), `${ORG}/members/tech1`)));
  });
  test("org doc is not client-writable", async () => {
    await assertFails(setDoc(doc(as("tech1"), ORG), { name: "x", open: true }));
  });
});

describe("buildings and history", () => {
  test("members read and write buildings", async () => {
    await assertSucceeds(getDoc(doc(as("tech1"), `${ORG}/buildings/b7`)));
    await assertSucceeds(setDoc(doc(as("tech1"), `${ORG}/buildings/b9`), { alias: "B9" }));
  });
  test("non-members denied", async () => {
    await assertFails(getDoc(doc(as("new1"), `${ORG}/buildings/b7`)));
    await assertFails(setDoc(doc(as("new1"), `${ORG}/buildings/b9`), { alias: "B9" }));
    await assertFails(getDoc(doc(as("tech1"), `${CLOSED}/buildings/x`)));
  });
  test("history is read-only for members, never client-writable", async () => {
    await assertSucceeds(getDoc(doc(as("tech1"), `${ORG}/buildings/b7/history/h1`)));
    await assertFails(setDoc(doc(as("senior1"), `${ORG}/buildings/b7/history/h2`), { rule: "x" }));
    await assertFails(updateDoc(doc(as("tech1"), `${ORG}/buildings/b7/history/h1`), { rule: "x" }));
    await assertFails(getDoc(doc(as("new1"), `${ORG}/buildings/b7/history/h1`)));
  });
});

describe("inspections, findings, jobs, proposals", () => {
  test("members create inspections", async () => {
    await assertSucceeds(setDoc(doc(as("tech1"), `${ORG}/inspections/i2`), { buildingId: "b7" }));
    await assertFails(setDoc(doc(as("new1"), `${ORG}/inspections/i2`), { buildingId: "b7" }));
  });
  test("finding create needs rev 0; update needs rev+1", async () => {
    await assertSucceeds(setDoc(doc(as("tech1"), `${ORG}/inspections/i1/findings/f2`), { rev: 0 }));
    await assertFails(setDoc(doc(as("tech1"), `${ORG}/inspections/i1/findings/f3`), { rev: 5 }));
    await assertSucceeds(updateDoc(doc(as("tech1"), `${ORG}/inspections/i1/findings/f1`), { rev: 1, text: "edit" }));
    await assertFails(updateDoc(doc(as("tech1"), `${ORG}/inspections/i1/findings/f1`), { rev: 0, text: "stale" }));
    await assertFails(updateDoc(doc(as("tech1"), `${ORG}/inspections/i1/findings/f1`), { rev: 7 }));
  });
  test("non-members cannot touch findings", async () => {
    await assertFails(getDoc(doc(as("new1"), `${ORG}/inspections/i1/findings/f1`)));
    await assertFails(setDoc(doc(as("new1"), `${ORG}/inspections/i1/findings/f9`), { rev: 0 }));
  });
  test("jobs must be created unapproved with masked string and int baseRev", async () => {
    const p = `${ORG}/inspections/i1/jobs/j1`;
    await assertSucceeds(setDoc(doc(as("tech1"), p), { kind: "SECOND_OPINION", approved: false, maskedPayload: "x [CODE-1]", baseRev: 0 }));
    await assertFails(setDoc(doc(as("tech1"), `${p}b`), { kind: "SECOND_OPINION", approved: true, maskedPayload: "x", baseRev: 0 }));
    await assertFails(setDoc(doc(as("tech1"), `${p}c`), { kind: "SECOND_OPINION", approved: false, baseRev: 0 }));
    await assertFails(setDoc(doc(as("tech1"), `${p}d`), { kind: "SECOND_OPINION", approved: false, maskedPayload: "x", baseRev: "0" }));
    await assertSucceeds(updateDoc(doc(as("tech1"), p), { approved: true }));
    await assertFails(setDoc(doc(as("new1"), `${p}e`), { approved: false, maskedPayload: "x", baseRev: 0 }));
  });
  test("proposals readable and writable by members only", async () => {
    const p = `${ORG}/inspections/i1/findings/f1/proposals/p1`;
    await assertSucceeds(setDoc(doc(as("tech1"), p), { proposedClass: "critical", baseRev: 0 }));
    await assertFails(getDoc(doc(as("new1"), p)));
  });
});

describe("company rules", () => {
  test("members read, only seniors write", async () => {
    const p = `${ORG}/companyRules/r1`;
    await assertSucceeds(setDoc(doc(as("senior1"), p), { component: "fdc", ruleId: "NC-FDC-01" }));
    await assertSucceeds(getDoc(doc(as("tech1"), p)));
    await assertFails(setDoc(doc(as("tech1"), `${ORG}/companyRules/r2`), { component: "fdc" }));
    await assertFails(getDoc(doc(as("new1"), p)));
    await assertSucceeds(deleteDoc(doc(as("senior1"), p)));
  });
});
