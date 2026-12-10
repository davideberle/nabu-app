#!/usr/bin/env node
// Dec 7 (quest frame 2): seeds an ISOLATED local learning database for the Visit 13 «Die Flosse heilt» render checks. A FICTIONAL
// Santiago (Visits 1–12 finished, typing lesson 9 done, keyboard confirmed, turtle «Flip», Inselkasse 17) is played up to the named
// point by the real engine (src/lib/family-learning-visit13-walk.ts); nothing is copied from a real record, nothing leaves /tmp.
//   node scripts/visit13-seed.mjs --dir /tmp/<db-dir> --point typing|briefing|card|fingers|tick|radio|spot|tens|laps|rosa|kasse|beach|dive|passed|write|spelling|complete|debrief
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { createClient } from "@libsql/client";
import { applyLearningOp } from "../src/lib/family-learning-state.ts";
import { buildMissionView } from "../src/lib/family-learning-mission.ts";
import { flosse, makeEnv13, s12, startedSantiago13, walkVisit13 } from "../src/lib/family-learning-visit13-walk.ts";

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const dir = opt("--dir", null);
const point = opt("--point", "briefing");
if (!dir || !dir.startsWith("/tmp/")) {
  console.error("--dir under /tmp is required (isolated database only)");
  process.exit(2);
}
if (!fs.existsSync(`${dir}/nabu.db`)) execFileSync(process.execPath, [new URL("./visit11-seed.mjs", import.meta.url).pathname, "--dir", dir], { stdio: "inherit" });

const env = makeEnv13(Date.now() - 3 * 3600_000);
const m = (s, action) => applyLearningOp(s, { op: "mission", action }, env).state;
/** Walk to `until` and have that step open (the walk may already have opened it with «Weiter»). */
const at = (until, mode = "right") => {
  let s = walkVisit13(mode, env, { until }).state;
  const v = buildMissionView(s, s12, "v14");
  if (v.active?.id === until) return s;
  const place = flosse.steps.find((x) => x.id === until).place;
  if (v.position !== place) s = m(s, { a: "arrive", place });
  return m(s, { a: "open", step: until });
};
const POINTS = { typing: () => m(startedSantiago13(env), { a: "open", step: "D0-TYPING" }), briefing: () => at("D1-BRIEFING"), card: () => walkVisit13("right", env, { until: "D2-HAND" }).state, fingers: () => at("D2-FINGERS"), tick: () => at("D3-PADDLE"), radio: () => at("D4-RADIO"), spot: () => at("D5-SPOT"), tens: () => at("D6-TENS"), laps: () => at("D7-LAPS"), rosa: () => at("D9-ROSA"), kasse: () => at("D10-KASSE"), beach: () => at("D11-BEACH"), dive: () => at("D13-LOGBOOK"), passed: () => at("D13P-PASSED"), write: () => at("D14-AKTE"), spelling: () => at("D14-AKTE"), complete: () => walkVisit13("mixed", env, { finish: false }).state, debrief: () => walkVisit13("mixed", env).state };
if (!POINTS[point]) throw new Error(`--point ${Object.keys(POINTS).join("|")}`);
const s = POINTS[point]();
const c = createClient({ url: `file:${dir}/nabu.db` });
const old = JSON.parse(String((await c.execute({ sql: "SELECT state_json FROM family_learning_missions WHERE child_id = 'santiago'" })).rows[0].state_json));
s.base = old.base;
s.revision = (old.revision ?? 0) + 1;
await c.execute({ sql: "UPDATE family_learning_missions SET state_json = ? WHERE child_id = 'santiago'", args: [JSON.stringify(s)] });
await c.execute({ sql: "INSERT OR REPLACE INTO family_learning_parent_settings (child_id, key, value, updated_at) VALUES (?, ?, ?, ?)", args: ["santiago", "keyboard_layout", "ch-de-qwertz", new Date().toISOString()] });
const run = s.missions?.["MISSION-FLIP-FLOSSE"];
console.log(JSON.stringify({ point, visits: s.visits.map((v) => `${v.id}${v.finishedAt ? "" : "*"}`).join(","), active: run?.active ?? null, finished: run?.finishedAt ?? null, taler: s.island?.taler ?? null }));
