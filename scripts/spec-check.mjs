// Validates /spec: JSON parses, referenced files exist, rule IDs consistent, Remote Config parity.
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const S = (p) => path.join(root, "spec", p);
const errs = [];
const read = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch (e) { errs.push(`${p}: ${e.message}`); return null; } };
for (const f of fs.readdirSync(S(""))) if (f.endsWith(".json")) read(S(f));
for (const f of fs.readdirSync(S("golden"))) if (f.endsWith(".json")) read(S("golden/" + f));
const spec = read(S("spec.json"));
const files = [...Object.values(spec.files).filter((v) => typeof v === "string"), ...Object.values(spec.files.prompts)];
for (const f of files) if (!fs.existsSync(S(f))) errs.push(`missing spec file ${f}`);
const rp = read(S(spec.files.rulePack));
const ids = new Map(rp.rules.map((r) => [r.id, r]));
if (ids.size !== rp.rules.length) errs.push("duplicate rule IDs");
if (rp.rules.length < 20 || rp.rules.length > 30) errs.push(`rule pack has ${rp.rules.length} lines (want 20-30)`);
const idRe = /^[A-Z]{2,3}-[A-Z0-9]{2,4}-[0-9]{2}$/;
for (const r of rp.rules) {
  if (!idRe.test(r.id)) errs.push(`bad rule id ${r.id}`);
  if (!spec.enums.cls.includes(r.class)) errs.push(`${r.id}: bad class`);
  if (!spec.enums.comp.includes(r.component)) errs.push(`${r.id}: bad component`);
}
const locked = { "NC-ESC-01": "noncritical", "IMP-CV-01": "impairment", "OBS-5YR-01": "observation" };
for (const [id, cls] of Object.entries(locked)) if (ids.get(id)?.class !== cls) errs.push(`locked rule ${id} must be ${cls}`);
for (const e of read(S(spec.files.fewshot)).examples) for (const f of e.output.f) {
  const r = ids.get(f.rule);
  if (!r) errs.push(`fewshot ${e.id}: unknown rule ${f.rule}`); else if (r.class !== f.cls) errs.push(`fewshot ${e.id}: class ${f.cls} != rule ${r.class}`);
  if (f.text.split(/\s+/).length > 20) errs.push(`fewshot ${e.id}: text over 20 words`);
  if (f.loc.split(/\s+/).filter(Boolean).length > 6) errs.push(`fewshot ${e.id}: loc over 6 words`);
}
const comps = read(S(spec.files.components));
for (const r of Object.values(comps.guardCategoryToRule)) if (!ids.has(r)) errs.push(`components: unknown rule ${r}`);
for (const m of read(S(spec.files.mock)).rules) if (!ids.has(m.rule)) errs.push(`mock: unknown rule ${m.rule}`);
const rc = read(S(spec.files.remoteConfigDefaults));
const tplPath = path.join(root, "firebase/remoteconfig.template.json");
if (fs.existsSync(tplPath)) {
  const tpl = read(tplPath);
  const keys = Object.keys(tpl.parameters ?? {}).sort();
  if (JSON.stringify(keys) !== JSON.stringify(Object.keys(rc).sort())) errs.push("Remote Config template keys differ from spec defaults");
  for (const [k, v] of Object.entries(rc)) if (tpl.parameters?.[k]?.defaultValue?.value !== String(v)) errs.push(`Remote Config ${k}: template ${tpl.parameters?.[k]?.defaultValue?.value} != spec ${v}`);
}
if (rc.prompt_version !== spec.promptVersion || rc.rule_pack_version !== spec.rulePackVersion) errs.push("RC defaults versions differ from spec.json");
if (/gemini-2\.5/.test(JSON.stringify(rc))) errs.push("Gemini 2.5 models are not allowed (D9)");
if (errs.length) { console.error("spec-check FAILED\n" + errs.join("\n")); process.exit(1); }
console.log(`spec-check: ok (${rp.rules.length} rules, ${files.length} files)`);
