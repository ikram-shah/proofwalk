// Validates /spec: JSON parses, files exist, rule packs are internally consistent, Remote Config template matches defaults.
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const S = (p) => path.join(root, "spec", p);
const errs = [];
const read = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch (e) { errs.push(`${p}: ${e.message}`); return null; } };
for (const f of fs.readdirSync(S(""))) if (f.endsWith(".json")) read(S(f));
if (fs.existsSync(S("golden"))) for (const f of fs.readdirSync(S("golden"))) if (f.endsWith(".json")) read(S("golden/" + f));
const spec = read(S("spec.json"));
const flat = (o) => Object.values(o).flatMap((v) => (typeof v === "string" ? [v] : flat(v)));
const files = flat(spec.files);
for (const f of files) if (!fs.existsSync(S(f))) errs.push(`missing spec file ${f}`);
// Every spec file must be in the spec.json file map, which is what the Swift Spec loader reads (TS imports each one).
const walk = (d) => fs.readdirSync(S(d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "golden" ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]));
for (const f of walk("")) if (f !== "spec.json" && !files.includes(f)) errs.push(`spec file not in spec.json files map: ${f}`);
const ev = read(S(spec.files.evidence));
// Every regex in the evidence parser must compile and stay portable to NSRegularExpression (no lookbehind).
const regexes = [...ev.locations, ...ev.scan.fractions.map((f) => f[0]), ...ev.scan.units.map((u) => u[0])];
for (const p of regexes) { try { new RegExp(p); } catch { errs.push(`evidence: bad regex ${p}`); } if (/\(\?<[=!]/.test(p)) errs.push(`evidence: lookbehind not portable: ${p}`); }
// Measure kinds the number reader can produce: the words after/before a number and the unit kinds ("in"/"mm" become one of these).
const KINDS = new Set([...Object.values(ev.scan.kindAfter), ...Object.values(ev.scan.kindBefore), ...ev.scan.units.map((u) => u[1])].filter((k) => !["other", "in", "mm"].includes(k)));
let nDefects = 0, nElements = 0;
for (const [name, file] of Object.entries(spec.files.packs)) {
  const rp = read(S(file));
  if (rp.pack !== name) errs.push(`${file}: pack name ${rp.pack} != ${name}`);
  const evIds = new Set(rp.evidence.map((e) => e.id));
  if (evIds.size !== rp.evidence.length) errs.push(`${name}: duplicate evidence ids`);
  for (const e of rp.evidence) for (const k of e.detect.measure ?? []) if (!KINDS.has(k)) errs.push(`${name}: evidence ${e.id} unknown measure ${k}`);
  for (const id of [...rp.always, ...rp.changeEvidence, ...rp.priority]) if (!evIds.has(id)) errs.push(`${name}: unknown evidence id ${id}`);
  if (rp.priority.length !== evIds.size) errs.push(`${name}: priority must list every evidence id`);
  const dIds = new Map(rp.defects.map((d) => [d.id, d]));
  if (dIds.size !== rp.defects.length) errs.push(`${name}: duplicate defect ids`);
  for (const d of rp.defects) {
    if (!/^[A-Z0-9]{1,6}$/.test(d.id)) errs.push(`${name}: bad defect id ${d.id}`);
    for (const k of ["1", "2", "3", "4"]) if (typeof d.cells[k] !== "string") errs.push(`${name} ${d.id}: missing cell ${k}`);
    if (typeof d.verified !== "boolean" || !d.cite) errs.push(`${name} ${d.id}: needs verified + cite`);
    for (const [cs, ids] of Object.entries(d.evidence)) { if (!/^[1-4]$/.test(cs)) errs.push(`${name} ${d.id}: bad needs key ${cs}`); for (const id of ids) if (!evIds.has(id)) errs.push(`${name} ${d.id}: unknown evidence ${id}`); }
    for (const m of d.measure) {
      if (!KINDS.has(m.kind)) errs.push(`${name} ${d.id}: unknown measure kind ${m.kind}`);
      const last = m.bands[m.bands.length - 1];
      if (last.below !== undefined || last.atMost !== undefined) errs.push(`${name} ${d.id}: last band must be open`);
      let prev = -Infinity;
      for (const b of m.bands.slice(0, -1)) { const v = b.below ?? b.atMost; if (!(v > prev)) errs.push(`${name} ${d.id}: bands not ascending`); prev = v; }
    }
    for (const c of d.cues) if (!(c.cs >= 1 && c.cs <= 4)) errs.push(`${name} ${d.id}: bad cue cs`);
  }
  for (const el of rp.elements) for (const d of el.defects) if (!dIds.has(d)) errs.push(`${name} element ${el.id}: unknown defect ${d}`);
  nDefects += rp.defects.length; nElements += rp.elements.length;
}
const rc = read(S(spec.files.remoteConfigDefaults));
const tplPath = path.join(root, "firebase/remoteconfig.template.json");
if (fs.existsSync(tplPath)) {
  const tpl = read(tplPath);
  const keys = Object.keys(tpl.parameters ?? {}).sort();
  if (JSON.stringify(keys) !== JSON.stringify(Object.keys(rc).sort())) errs.push("Remote Config template keys differ from spec defaults");
  for (const [k, v] of Object.entries(rc)) if (tpl.parameters?.[k]?.defaultValue?.value !== String(v)) errs.push(`Remote Config ${k}: template ${tpl.parameters?.[k]?.defaultValue?.value} != spec ${v}`);
}
if (rc.prompt_version !== spec.promptVersion || rc.rule_pack_version !== spec.rulePackVersion) errs.push("RC defaults versions differ from spec.json");
if (rc.max_output_tokens !== spec.maxOutputTokens) errs.push("RC max_output_tokens differs from spec.json");
// The cloud answer cap is a constant in the Swift provider: keep it equal to spec.json cloudMaxOutputTokens.
for (const f of ["ios/ElementCall/Sources/FirebaseHybridProvider.swift"]) {
  const m = fs.readFileSync(path.join(root, f), "utf8").match(/cloudMaxOutputTokens = (\d+)/);
  if (!m || Number(m[1]) !== spec.cloudMaxOutputTokens) errs.push(`${f}: cloud output cap differs from spec.json cloudMaxOutputTokens`);
}
if (/gemini-2\.5/.test(JSON.stringify(rc))) errs.push("Gemini 2.5 models are not allowed");
if (errs.length) { console.error("spec-check FAILED\n" + errs.join("\n")); process.exit(1); }
console.log(`spec-check: ok (${nElements} elements, ${nDefects} defects, ${files.length} files)`);
