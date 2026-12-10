#!/usr/bin/env node
// Dec 10: writes (or refreshes) the manifest entry of santiago-expedition-v13.json right after v12's, keeping every other entry.
import fs from "node:fs";
import crypto from "node:crypto";
const p = new URL("../src/data/family-learning/manifest.json", import.meta.url);
const m = JSON.parse(fs.readFileSync(p, "utf8"));
const f = "content/santiago-expedition-v13.json";
const b = fs.readFileSync(new URL(`../src/data/family-learning/${f}`, import.meta.url));
const entry = { sha256: crypto.createHash("sha256").update(b).digest("hex"), bytes: b.length };
const out = {};
for (const [k, v] of Object.entries(m.files)) {
  if (k === f) continue;
  out[k] = v;
  if (k === "content/santiago-expedition-v12.json") out[f] = entry;
}
m.files = out;
fs.writeFileSync(p, JSON.stringify(m, null, 2) + "\n");
console.log(f, entry);
