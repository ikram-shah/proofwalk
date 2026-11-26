import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, test } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from "firebase/firestore";

let env: RulesTestEnvironment;
const ORG = "orgs/district-4";
const CLOSED = "orgs/closed-org";
const B = `${ORG}/bridges/33-0142`;
const CALL = `${ORG}/inspections/i1/calls/c1`;
// An org that is not open: members are added by an admin, and the role rules apply.
const M = "orgs/managed-org";
const MB = `${M}/bridges/33-0142`;
const MCALL = `${M}/inspections/i1/calls/c1`;

beforeAll(async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080").split(":");
  env = await initializeTestEnvironment({
    projectId: "demo-elementcall",
    firestore: { host, port: Number(port), rules: fs.readFileSync(path.resolve(__dirname, "../../firestore.rules"), "utf8") },
  });
});
afterAll(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, ORG), { name: "District 4", open: true });
    await setDoc(doc(db, CLOSED), { name: "Closed", open: false });
    await setDoc(doc(db, `${ORG}/members/insp1`), { role: "inspector", joinedAt: 1 });
    await setDoc(doc(db, `${ORG}/members/mgr1`), { role: "manager", joinedAt: 1 });
    await setDoc(doc(db, B), { name: "County Rd 18 over Mill Creek", record: { "B.C.08": "" } });
    await setDoc(doc(db, `${B}/history/12-2024`), { elementId: "12", year: 2024, cs: 1 });
    await setDoc(doc(db, `${ORG}/inspections/i1`), { structureId: "33-0142" });
    await setDoc(doc(db, CALL), { rev: 0, cs: 2, elementId: "12" });
    await setDoc(doc(db, `${CLOSED}/bridges/x`), { name: "X" });
    await setDoc(doc(db, `${ORG}/inspections/mine`), { structureId: "33-0142", by: "insp1" });
    await setDoc(doc(db, `${ORG}/inspections/mine/calls/c1`), { rev: 0, cs: 2, elementId: "12" });
    await setDoc(doc(db, M), { name: "Managed", open: false });
    await setDoc(doc(db, `${M}/members/insp1`), { role: "inspector", joinedAt: 1 });
    await setDoc(doc(db, `${M}/members/mgr1`), { role: "manager", joinedAt: 1 });
    await setDoc(doc(db, MB), { name: "County Rd 18 over Mill Creek", record: { "B.C.08": "" } });
    await setDoc(doc(db, `${MB}/history/12-2024`), { elementId: "12", year: 2024, cs: 1 });
    await setDoc(doc(db, `${M}/inspections/i1`), { structureId: "33-0142" });
    await setDoc(doc(db, MCALL), { rev: 0, cs: 2, elementId: "12" });
  });
});

const as = (uid: string | null) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();

describe("orgs and membership", () => {
  test("unauthenticated cannot read anything", async () => {
    await assertFails(getDoc(doc(as(null), ORG)));
    await assertFails(getDoc(doc(as(null), B)));
  });
  test("signed-in non-member can read an open org doc, not a closed one, and no bridges", async () => {
    await assertSucceeds(getDoc(doc(as("new1"), ORG)));
    await assertFails(getDoc(doc(as("new1"), CLOSED)));
    await assertFails(getDoc(doc(as("new1"), B)));
  });
  test("join an open org as yourself", async () => {
    await assertSucceeds(setDoc(doc(as("new1"), `${ORG}/members/new1`), { role: "inspector", joinedAt: 2 }));
  });
  test("cannot join as someone else, a closed org, a bad role or extra fields", async () => {
    await assertFails(setDoc(doc(as("new1"), `${ORG}/members/other`), { role: "inspector", joinedAt: 2 }));
    await assertFails(setDoc(doc(as("new1"), `${CLOSED}/members/new1`), { role: "inspector", joinedAt: 2 }));
    await assertFails(setDoc(doc(as("new1"), `${ORG}/members/new1`), { role: "admin", joinedAt: 2 }));
    await assertFails(setDoc(doc(as("new1"), `${ORG}/members/new1`), { role: "inspector", joinedAt: 2, x: 1 }));
  });
  test("role toggle only on your own doc and only the role field", async () => {
    await assertSucceeds(updateDoc(doc(as("insp1"), `${ORG}/members/insp1`), { role: "manager" }));
    await assertFails(updateDoc(doc(as("insp1"), `${ORG}/members/mgr1`), { role: "inspector" }));
    await assertFails(updateDoc(doc(as("insp1"), `${ORG}/members/insp1`), { joinedAt: 9 }));
  });
});

describe("managed org: bridges, history and cards", () => {
  test("members read bridges; inspectors may only fill the SNBI record", async () => {
    await assertSucceeds(getDoc(doc(as("insp1"), MB)));
    await assertSucceeds(updateDoc(doc(as("insp1"), MB), { record: { "B.C.08": "6" } }));
    await assertFails(updateDoc(doc(as("insp1"), MB), { name: "renamed" }));
    await assertSucceeds(updateDoc(doc(as("mgr1"), MB), { name: "renamed" }));
    await assertFails(setDoc(doc(as("insp1"), `${M}/bridges/new`), { name: "n" }));
  });
  test("history is read-only for everyone", async () => {
    await assertSucceeds(getDoc(doc(as("insp1"), `${MB}/history/12-2024`)));
    await assertFails(setDoc(doc(as("mgr1"), `${MB}/history/12-2025`), { cs: 2 }));
  });
  test("cards cached by members with a compiledBy tag", async () => {
    await assertSucceeds(setDoc(doc(as("insp1"), `${MB}/cards/12`), { card: { pack: "bridge" }, compiledBy: "code" }));
    await assertFails(setDoc(doc(as("insp1"), `${MB}/cards/12`), { card: { pack: "bridge" }, compiledBy: "model" }));
    await assertFails(setDoc(doc(as("new1"), `${MB}/cards/12`), { card: {}, compiledBy: "code" }));
  });
  test("closed org data stays closed", async () => { await assertFails(getDoc(doc(as("insp1"), `${CLOSED}/bridges/x`))); });
});

describe("managed org: calls and re-checks", () => {
  test("calls start at rev 0 with an int CS and step rev by one", async () => {
    await assertSucceeds(setDoc(doc(as("insp1"), `${M}/inspections/i1/calls/c2`), { rev: 0, cs: 3 }));
    await assertFails(setDoc(doc(as("insp1"), `${M}/inspections/i1/calls/c3`), { rev: 1, cs: 3 }));
    await assertFails(setDoc(doc(as("insp1"), `${M}/inspections/i1/calls/c4`), { rev: 0, cs: "CS3" }));
    await assertSucceeds(updateDoc(doc(as("insp1"), MCALL), { rev: 1, cs: 3 }));
    await assertFails(updateDoc(doc(as("insp1"), MCALL), { rev: 5, cs: 3 }));
    await assertFails(deleteDoc(doc(as("insp1"), MCALL)));
  });
  test("re-checks are append-only and carry the rev they read", async () => {
    const r = `${MCALL}/rechecks/r1`;
    await assertSucceeds(setDoc(doc(as("insp1"), r), { v: "DISAGREE", cs: 3, baseRev: 0, reason: "photo shows pack rust" }));
    await assertFails(setDoc(doc(as("insp1"), `${MCALL}/rechecks/r2`), { v: "MAYBE", baseRev: 0 }));
    await assertFails(setDoc(doc(as("insp1"), `${MCALL}/rechecks/r3`), { v: "AGREE" }));
    await assertFails(updateDoc(doc(as("insp1"), r), { v: "AGREE" }));
  });
});

describe("managed org: photo thumbnail", () => {
  test("members add a JPEG thumbnail once; no edits", async () => {
    const ph = `${MCALL}/photo/main`;
    await assertSucceeds(setDoc(doc(as("insp1"), ph), { jpegBase64: "AAAA", bytes: 3 }));
    await assertFails(setDoc(doc(as("insp1"), `${MCALL}/photo/other`), { jpeg: 1 }));
    await assertFails(updateDoc(doc(as("insp1"), ph), { jpegBase64: "BBBB" }));
    await assertFails(setDoc(doc(as("new1"), `${MCALL}/photo/x`), { jpegBase64: "AAAA" }));
  });
});

describe("managed org: certification and overrides", () => {
  test("only a manager certifies, as themselves, once", async () => {
    await assertFails(setDoc(doc(as("insp1"), `${M}/certifications/c1`), { by: "insp1", structureId: "33-0142" }));
    await assertFails(setDoc(doc(as("mgr1"), `${M}/certifications/c1`), { by: "insp1", structureId: "33-0142" }));
    await assertSucceeds(setDoc(doc(as("mgr1"), `${M}/certifications/c1`), { by: "mgr1", structureId: "33-0142" }));
    await assertFails(updateDoc(doc(as("mgr1"), `${M}/certifications/c1`), { structureId: "x" }));
  });
  test("district overrides: members read, managers write", async () => {
    await assertFails(setDoc(doc(as("insp1"), `${M}/overrides/o1`), { text: "x" }));
    await assertSucceeds(setDoc(doc(as("mgr1"), `${M}/overrides/o1`), { text: "x" }));
    await assertSucceeds(getDoc(doc(as("insp1"), `${M}/overrides/o1`)));
  });
});

describe("public demo (open org): read the district, change nothing, sandbox your own visits", () => {
  test("the web app's exact load (web/app/src/data.ts): a new anonymous visitor joins, then every read it makes succeeds", async () => {
    const db = as("anon-new");
    await assertFails(getDoc(doc(db, `${ORG}/members/anon-new`))); // not joined yet: the app reads this failure as "join"
    await assertSucceeds(setDoc(doc(db, `${ORG}/members/anon-new`), { role: "manager", joinedAt: Date.now() }));
    await assertSucceeds(getDocs(collection(db, `${ORG}/bridges`)));
    await assertSucceeds(getDocs(collection(db, `${ORG}/overrides`)));
    await assertSucceeds(getDocs(collection(db, `${ORG}/certifications`)));
    await assertSucceeds(getDocs(collection(db, `${B}/history`)));
    await assertSucceeds(getDocs(collection(db, `${ORG}/inspections`)));
    await assertSucceeds(getDocs(collection(db, `${ORG}/inspections/i1/calls`)));
    // A returning visitor reads their member doc directly.
    await assertSucceeds(getDoc(doc(db, `${ORG}/members/anon-new`)));
  });
  test("a visitor who joined as manager reads the district but cannot change it", async () => {
    await assertSucceeds(setDoc(doc(as("v1"), `${ORG}/members/v1`), { role: "manager", joinedAt: 2 }));
    await assertSucceeds(getDoc(doc(as("v1"), B)));
    await assertSucceeds(getDoc(doc(as("v1"), `${B}/history/12-2024`)));
    await assertSucceeds(getDoc(doc(as("v1"), `${ORG}/inspections/i1`)));
    await assertFails(updateDoc(doc(as("v1"), B), { name: "renamed" }));
    await assertFails(updateDoc(doc(as("v1"), B), { record: { "B.C.08": "6" } }));
    await assertFails(setDoc(doc(as("v1"), `${ORG}/bridges/new`), { name: "n" }));
    await assertFails(deleteDoc(doc(as("v1"), B)));
    await assertFails(setDoc(doc(as("v1"), `${B}/history/12-2025`), { cs: 4 }));
    await assertFails(setDoc(doc(as("v1"), `${B}/cards/12`), { card: { pack: "bridge" }, compiledBy: "code" }));
    await assertFails(setDoc(doc(as("v1"), `${ORG}/overrides/o1`), { text: "x" }));
    await assertFails(setDoc(doc(as("v1"), `${ORG}/certifications/c1`), { by: "v1", structureId: "33-0142" }));
  });
  test("seeded and other people's visits cannot be changed", async () => {
    await assertFails(updateDoc(doc(as("mgr1"), `${ORG}/inspections/i1`), { doneAt: "x" }));
    await assertFails(setDoc(doc(as("mgr1"), `${ORG}/inspections/i1`), { structureId: "33-0142", by: "mgr1" }));
    await assertFails(updateDoc(doc(as("mgr1"), CALL), { rev: 1, cs: 4 }));
    await assertFails(setDoc(doc(as("mgr1"), `${ORG}/inspections/i1/calls/c9`), { rev: 0, cs: 4 }));
    await assertFails(updateDoc(doc(as("mgr1"), `${ORG}/inspections/mine`), { doneAt: "x" }));
    await assertFails(setDoc(doc(as("mgr1"), `${ORG}/inspections/mine/calls/c9`), { rev: 0, cs: 4 }));
    await assertFails(setDoc(doc(as("mgr1"), `${ORG}/inspections/mine/calls/c1/photo/main`), { jpegBase64: "AAAA" }));
    await assertFails(setDoc(doc(as("mgr1"), `${ORG}/inspections/mine/calls/c1/rechecks/r1`), { v: "AGREE", baseRev: 0 }));
  });
  test("your own visit: create it as yourself, then add and step calls under it", async () => {
    await assertSucceeds(setDoc(doc(as("insp1"), `${ORG}/inspections/new`), { structureId: "33-0142", by: "insp1", syncedAt: 1 }));
    await assertSucceeds(setDoc(doc(as("insp1"), `${ORG}/inspections/new`), { doneAt: "2026-11-25", report: { changes: [] }, by: "insp1" }, { merge: true }));
    await assertSucceeds(setDoc(doc(as("insp1"), `${ORG}/inspections/new/calls/c1`), { rev: 0, cs: 2, note: "map cracking" }));
    await assertSucceeds(updateDoc(doc(as("insp1"), `${ORG}/inspections/new/calls/c1`), { rev: 1, cs: 3 }));
    await assertSucceeds(setDoc(doc(as("insp1"), `${ORG}/inspections/mine/calls/c2`), { rev: 0, cs: 1 }));
    await assertSucceeds(setDoc(doc(as("insp1"), `${ORG}/inspections/mine/calls/c1/rechecks/r1`), { v: "AGREE", baseRev: 0 }));
  });
  test("a visit must name you, carry known fields only, and keep its owner", async () => {
    await assertFails(setDoc(doc(as("insp1"), `${ORG}/inspections/x1`), { structureId: "33-0142" }));
    await assertFails(setDoc(doc(as("insp1"), `${ORG}/inspections/x2`), { structureId: "33-0142", by: "mgr1" }));
    await assertFails(setDoc(doc(as("insp1"), `${ORG}/inspections/x3`), { structureId: "33-0142", by: "insp1", extra: 1 }));
    await assertFails(updateDoc(doc(as("insp1"), `${ORG}/inspections/mine`), { by: "mgr1" }));
    await assertFails(deleteDoc(doc(as("insp1"), `${ORG}/inspections/mine`)));
  });
  test("a note longer than 4000 characters is refused", async () => {
    await assertFails(setDoc(doc(as("insp1"), `${ORG}/inspections/mine/calls/c3`), { rev: 0, cs: 2, note: "x".repeat(4001) }));
    await assertFails(setDoc(doc(as("insp1"), `${ORG}/inspections/mine/calls/c4`), { rev: 0, cs: 2, note: 5 }));
  });
  test("a non-member cannot write a visit even with by == self", async () => {
    await assertFails(setDoc(doc(as("new1"), `${ORG}/inspections/n1`), { structureId: "33-0142", by: "new1" }));
  });
  test("no photo uploads in the public demo, even under your own visit", async () => {
    await assertFails(setDoc(doc(as("insp1"), `${ORG}/inspections/mine/calls/c1/photo/main`), { jpegBase64: "AAAA" }));
  });
  test("a frozen demo: reads still work, nobody writes a visit, call or re-check", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await updateDoc(doc(ctx.firestore(), ORG), { frozen: true }); });
    await assertSucceeds(getDocs(collection(as("insp1"), `${ORG}/inspections`)));
    await assertSucceeds(setDoc(doc(as("v2"), `${ORG}/members/v2`), { role: "manager", joinedAt: 3 }));
    await assertFails(setDoc(doc(as("insp1"), `${ORG}/inspections/new`), { structureId: "33-0142", by: "insp1" }));
    await assertFails(updateDoc(doc(as("insp1"), `${ORG}/inspections/mine`), { doneAt: "x" }));
    await assertFails(setDoc(doc(as("insp1"), `${ORG}/inspections/mine/calls/c2`), { rev: 0, cs: 1 }));
    await assertFails(updateDoc(doc(as("insp1"), `${ORG}/inspections/mine/calls/c1`), { rev: 1, cs: 3 }));
    await assertFails(setDoc(doc(as("insp1"), `${ORG}/inspections/mine/calls/c1/rechecks/r1`), { v: "AGREE", baseRev: 0 }));
  });
});
