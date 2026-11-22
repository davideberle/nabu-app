#!/usr/bin/env node
// Daily gameplay cap — builds the early-failure-gate receipt (schemaVersion 1) from the harness observations.
// The PLANNER owns and freezes the spec; this script never writes the spec, never evaluates assertions and never
// claims a pass: Nabu runs failure_gate.py on the frozen spec + this receipt.
//   node scripts/daily-cap-gate/build-receipt.mjs --spec <frozen-spec.json> --obs <observation dir> --root <root> --out <receipt.json>
// The receipt carries the spec's SHA-256 and the spec's own artifact inventory; every artifact is re-hashed under --root
// first, so a stale or edited candidate fails here before the gate.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, all) => (v.startsWith("--") ? [...acc, [v.slice(2), all[i + 1]]] : acc), []));
for (const k of ["spec", "obs", "root", "out"]) if (!args[k]) { console.error(`--${k} required`); process.exit(2); }
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const spec = JSON.parse(readFileSync(args.spec, "utf8"));
const root = resolve(args.root);
const changed = spec.artifactFiles.filter((f) => sha(join(root, f.path)) !== f.sha256).map((f) => f.path);
if (changed.length) { console.error(`artifact hash mismatch: ${changed.join(", ")}`); process.exit(1); }
const merged = {};
const files = ["family-daily-play.json", "family-daily-play-joined.json", "family-play-joined-daily.json", "ui-pl15/pl15-observations.json"];
const used = [];
for (const file of files) {
  let part;
  try { part = JSON.parse(readFileSync(join(args.obs, file), "utf8")); } catch { continue; }
  used.push(join(args.obs, file));
  for (const [id, values] of Object.entries(part)) {
    for (const key of Object.keys(values)) if (merged[id] && key in merged[id]) { console.error(`observation key collision ${id}/${key} (${file})`); process.exit(1); }
    merged[id] = { ...(merged[id] ?? {}), ...values };
  }
}
// PL17's two real-browser runs (flat files) are merged under PL17 with a run prefix.
for (const [run, file] of [["minus", "pl17-minus/pl17-observations.json"], ["plus", "pl17-plus/pl17-observations.json"]]) {
  let flat;
  try { flat = JSON.parse(readFileSync(join(args.obs, file), "utf8")); } catch { continue; }
  used.push(join(args.obs, file));
  merged.PL17 = merged.PL17 ?? {};
  for (const [key, value] of Object.entries(flat)) if (!key.startsWith("meterLease_") && !key.startsWith("familyLease_")) merged.PL17[`${run}${key[0].toUpperCase()}${key.slice(1)}`] = value;
}
const cases = spec.cases.map((c) => ({ id: c.id, observed: merged[c.id] ?? {}, evidence: used }));
const receipt = { schemaVersion: 1, specSha256: sha(args.spec), artifactFiles: spec.artifactFiles, cases };
writeFileSync(args.out, `${JSON.stringify(receipt, null, 2)}\n`);
console.log(`receipt written: ${args.out} (${cases.length} cases, ${spec.artifactFiles.length} artifacts)`);
