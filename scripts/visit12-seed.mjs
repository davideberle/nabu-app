#!/usr/bin/env node
// Dec 3 (quest frame): seeds an ISOLATED local learning database for the Visit 12 «Flips Speiseplan» render checks. A FICTIONAL
// Santiago (Visits 1–11 finished, typing lesson 9, keyboard confirmed, turtle «Flip») is played up to the named point by the real
// engine (src/lib/family-learning-visit12-walk.ts); nothing is copied from a real record, nothing leaves /tmp.
//   node scripts/visit12-seed.mjs --dir /tmp/<db-dir> --point briefing|card|tick|map|why|plastic|rosa|write|complete|debrief
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { createClient } from "@libsql/client";
import { applyLearningOp } from "../src/lib/family-learning-state.ts";
import { makeEnv, walkVisit12 } from "../src/lib/family-learning-visit12-walk.ts";

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const dir = opt("--dir", null);
const point = opt("--point", "briefing");
if (!dir || !dir.startsWith("/tmp/")) {
  console.error("--dir under /tmp is required (isolated database only)");
  process.exit(2);
}
if (!fs.existsSync(`${dir}/nabu.db`)) execFileSync(process.execPath, [new URL("./visit11-seed.mjs", import.meta.url).pathname, "--dir", dir], { stdio: "inherit" });

const env = makeEnv(Date.now() - 3 * 3600_000);
const flipName = (s) => ({ ...s, story: { ...(s.story ?? {}), turtleName: { value: "Flip", at: "2026-11-08T10:00:00.000Z", source: "child" } } });
const m = (s, action) => applyLearningOp(s, { op: "mission", action }, env).state;
const at = (until, place, step) => m(m(walkVisit12("right", env, { until, seed: flipName }).state, { a: "arrive", place }), { a: "open", step });
const states = {
  briefing: () => m(walkVisit12("right", env, { until: "Q1-BRIEFING", seed: flipName }).state, { a: "open", step: "Q1-BRIEFING" }),
  card: () => walkVisit12("right", env, { until: "Q2-ARTEN", seed: flipName }).state,
  tick: () => at("Q3H-GREEN", "pond", "Q3H-GREEN"),
  map: () => walkVisit12("right", env, { until: "Q4-FOOD", seed: flipName }).state,
  why: () => at("Q4-FOOD", "pond", "Q4-FOOD"),
  plastic: () => at("Q5-PLASTIC", "pond", "Q5-PLASTIC"),
  rosa: () => at("Q10-ROSA", "shop", "Q10-ROSA"),
  write: () => at("Q16-AKTE", "pond", "Q16-AKTE"),
  complete: () => walkVisit12("mixed", env, { finish: false, seed: flipName }).state,
  debrief: () => walkVisit12("mixed", env, { seed: flipName }).state,
};
if (!states[point]) throw new Error(`--point ${Object.keys(states).join("|")}`);
const s = states[point]();
const c = createClient({ url: `file:${dir}/nabu.db` });
const old = JSON.parse(String((await c.execute({ sql: "SELECT state_json FROM family_learning_missions WHERE child_id = 'santiago'" })).rows[0].state_json));
s.base = old.base;
s.revision = (old.revision ?? 0) + 1;
await c.execute({ sql: "UPDATE family_learning_missions SET state_json = ? WHERE child_id = 'santiago'", args: [JSON.stringify(s)] });
await c.execute({ sql: "INSERT OR REPLACE INTO family_learning_parent_settings (child_id, key, value, updated_at) VALUES (?, ?, ?, ?)", args: ["santiago", "keyboard_layout", "ch-de-qwertz", new Date().toISOString()] });
const run = s.missions?.["MISSION-FLIP-FOOD"];
console.log(JSON.stringify({ point, visits: s.visits.map((v) => `${v.id}${v.finishedAt ? "" : "*"}`).join(","), active: run?.active ?? null, finished: run?.finishedAt ?? null, taler: s.island?.taler ?? null }));
