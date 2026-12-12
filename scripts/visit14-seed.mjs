#!/usr/bin/env node
// Dec 10 (Visit 14): seeds an ISOLATED local learning database for the Visit 14 «Flips Freilassung» render checks. A FICTIONAL
// Santiago (Visits 1–13 finished, typing lesson 10 done, keyboard confirmed, turtle «Flip», Inselkasse 16) is played up to the
// named point by the real engine (src/lib/family-learning-visit14-walk.ts); nothing is copied from a real record, nothing leaves /tmp.
//   node scripts/visit14-seed.mjs --dir /tmp/<db-dir> --point <point> (see POINTS)
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { createClient } from "@libsql/client";
import { applyLearningOp } from "../src/lib/family-learning-state.ts";
import { buildMissionView } from "../src/lib/family-learning-mission.ts";
import { frei, makeEnv14, s13, startedSantiago14, walkVisit14 } from "../src/lib/family-learning-visit14-walk.ts";

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const dir = opt("--dir", null);
const point = opt("--point", "briefing");
if (!dir || !dir.startsWith("/tmp/")) {
  console.error("--dir under /tmp is required (isolated database only)");
  process.exit(2);
}
if (!fs.existsSync(`${dir}/nabu.db`)) execFileSync(process.execPath, [new URL("./visit11-seed.mjs", import.meta.url).pathname, "--dir", dir], { stdio: "inherit" });

const env = makeEnv14(Date.now() - 3 * 3600_000);
const m = (s, action) => applyLearningOp(s, { op: "mission", action }, env).state;
/** Walk to `until` and have that step open (the walk may already have opened it with «Weiter»). */
const at = (until, way = "cart", mode = "right") => {
  let s = walkVisit14(mode, way, env, { until }).state;
  const v = buildMissionView(s, s13, "v15");
  if (v.active?.id === until) return s;
  const place = frei.steps.find((x) => x.id === until).place;
  if (v.position !== place) s = m(s, { a: "arrive", place });
  return m(s, { a: "open", step: until });
};
const POINTS = {
  typing: () => m(startedSantiago14(env), { a: "open", step: "F0-TYPING" }),
  briefing: () => at("F1-BRIEFING"),
  card: () => walkVisit14("right", "cart", env, { until: "F2-COLD" }).state,
  cold: () => at("F2-COLD"),
  forecast: () => at("F3-FORECAST"),
  why: () => at("F4-WHY"),
  place: () => at("F5-PLACE"),
  pondmap: () => walkVisit14("right", "cart", env, { until: "F6-BOX" }).state,
  box: () => at("F6-BOX"),
  look: () => at("F6-LOOK"),
  toalla: () => at("F6-TOALLA"),
  mateo: () => at("F7-MATEO"),
  // Dec 12 (live fix): the browser check of Dr. Mateo's step with the in-scene guidance; and the tries used up.
  mateolive: () => at("F7-MATEO"),
  mateo3: () => ["Necesitamos una toalla.", "Necesitamos una toalla y agua.", "Necesitamos agua."].reduce((s, response) => m(s, { a: "produce", step: "F7-MATEO", response, modality: "typed" }), at("F7-MATEO")),
  coldwrong: () => at("F2-COLD"),
  way: () => at("F8-WAY"),
  cart: () => at("F8-CART", "cart"),
  boat: () => at("F8-BOAT", "boat"),
  spot: () => at("F9-SPOT"),
  releasecart: () => at("F10-RELEASE-CART", "cart"),
  releaseboat: () => at("F10-RELEASE-BOAT", "boat"),
  chart: () => at("F11-KM"),
  chartwrong: () => at("F11-KM"),
  easierkm: () => at("F11E-KM", "cart", "mixed"),
  rapita: () => at("F12-RAPITA"),
  hear: () => at("F13-HEAR"),
  gaps: () => at("F13-GAPS"),
  write: () => at("F14-AKTE"),
  complete: () => walkVisit14("right", "boat", env, { finish: false }).state,
  debrief: () => walkVisit14("right", "boat", env).state,
  homemap: () => walkVisit14("right", "cart", env).state,
};
if (!POINTS[point]) throw new Error(`--point ${Object.keys(POINTS).join("|")}`);
const s = POINTS[point]();
const c = createClient({ url: `file:${dir}/nabu.db` });
const old = JSON.parse(String((await c.execute({ sql: "SELECT state_json FROM family_learning_missions WHERE child_id = 'santiago'" })).rows[0].state_json));
s.base = old.base;
s.revision = (old.revision ?? 0) + 1;
await c.execute({ sql: "UPDATE family_learning_missions SET state_json = ? WHERE child_id = 'santiago'", args: [JSON.stringify(s)] });
await c.execute({ sql: "INSERT OR REPLACE INTO family_learning_parent_settings (child_id, key, value, updated_at) VALUES (?, ?, ?, ?)", args: ["santiago", "keyboard_layout", "ch-de-qwertz", new Date().toISOString()] });
const run = s.missions?.["MISSION-FLIP-FREI"];
console.log(JSON.stringify({ point, visits: s.visits.map((v) => `${v.id}${v.finishedAt ? "" : "*"}`).join(","), active: run?.active ?? null, finished: run?.finishedAt ?? null, taler: s.island?.taler ?? null }));
