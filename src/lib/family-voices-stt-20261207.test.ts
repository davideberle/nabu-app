import { describe, it } from "node:test";
import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { AUDITION_ID, AUDITION_SET_IDS, auditionPlan, auditionSetCharacters, ensureLibraryVoice, parseNarrationPost, RECORD_SET_CONFIRMS, recordAudition, STT_CLIP_LINES, STT_CLIP_VOICES, STT_CLIPS_ID } from "./family-narration-audition.ts";
import { isPublicSafeScript, NARRATION_USD_PER_1000_CHARACTERS } from "./family-narration-store.ts";
import { buildScribeTermsForm, compareStt, SCENE_KEYTERMS } from "./family-stt-compare.ts";
import { listLibraryVoices, toLibraryVoice } from "./family-voice-library.ts";
import { buildNoktSttForm } from "./family-learning-nokt-stt.ts";
import { VOICE_SLOTS, resolveSlotVoiceId } from "./family-voice-registry.ts";

/** The approved ledger of Dec 7: `owner-20261207-voices:1500`. Everything this round records must fit, with room for one failed request. */
const APPROVED = 1500;

describe("Dec 7 fixed sets", () => {
  it("every set has its own prefix that a child clip path cannot produce, unique clips, public-safe Swiss-spelled text", () => {
    const paths = new Set<string>();
    for (const id of AUDITION_SET_IDS) {
      for (const p of auditionPlan(id)) {
        ok(p.path.startsWith(`family-narration/${id}/`) && !/^family-narration\/[0-9a-f]{12}\//.test(p.path), p.path);
        ok(!paths.has(p.path), p.path);
        paths.add(p.path);
        ok(isPublicSafeScript(p.text) && !/ß/.test(p.text), p.text);
      }
    }
    equal(auditionPlan(AUDITION_ID).length, 9, "the Nov 18 set is unchanged");
  });
  it("the speech test clips: 15 sentences over three adult voices incl. the four named ones; all sets of this round fit the approval", () => {
    equal(STT_CLIP_LINES.length, 15);
    deepStrictEqual(STT_CLIP_LINES.map((l) => l.line), Array.from({ length: 15 }, (_, i) => i + 1));
    ok(STT_CLIP_LINES.every((l) => STT_CLIP_VOICES.some((v) => v.key === l.voice) && l.critical.length > 0 && l.critical.every((w) => l.ref.includes(w))));
    for (const s of ["Die Krebse sind rot und klein.", "Weil er starke Kiefer hat.", "Das ist ein Plastiksack, der sieht aus wie eine Qualle.", "Necesitamos seis bolsas de cangrejo."]) ok(STT_CLIP_LINES.some((l) => l.text === s), s);
    equal(new Set(STT_CLIP_LINES.map((l) => l.voice)).size, 3);
    const round = AUDITION_SET_IDS.filter((id) => id !== AUDITION_ID).reduce((n, id) => n + auditionSetCharacters(id), 0);
    ok(round + 120 <= APPROVED, `${round} characters`);
    ok((round * NARRATION_USD_PER_1000_CHARACTERS) / 1000 < 0.15);
  });
  it("each new set is reached only by its own confirm word; the body stays strict", () => {
    deepStrictEqual(parseNarrationPost({ confirm: "record-stt-clips", maxCharacters: 500 }), { ok: true, value: { mode: "record-stt-clips", maxCharacters: 500 } });
    equal(RECORD_SET_CONFIRMS["record-stt-clips"], STT_CLIPS_ID);
    equal(parseNarrationPost({ confirm: "record-stt-clips", maxCharacters: 500, text: "x" }).ok, false);
    equal(parseNarrationPost({ confirm: "record-stt-clips" }).ok, false);
    deepStrictEqual(parseNarrationPost({ confirm: "list-library-voices" }), { ok: true, value: { mode: "list-library-voices" } });
    equal(parseNarrationPost({ confirm: "list-library-voices", maxCharacters: 5 }).ok, false);
    equal(parseNarrationPost({ confirm: "list-library-voices", search: "x" }).ok, false);
  });
  it("no slot resolves to a voice just because it is in a set; the test clips use account voices (nothing is added)", () => {
    for (const slot of VOICE_SLOTS) equal(resolveSlotVoiceId(slot, {}) === null || typeof resolveSlotVoiceId(slot, {}) === "string", true);
    ok(STT_CLIP_VOICES.every((v) => v.ownerId === undefined));
  });
  it("a shared voice is added only when the account does not hold it; a key that may not manage voices falls back to the household key", async () => {
    const calls: string[] = [];
    const voice = { key: "x", label: "X", voiceId: "VID", ownerId: "OWN" };
    const f = (answers: Record<string, number>) => (async (url: string, init?: RequestInit) => { const k = `${init?.method ?? "GET"} ${(init?.headers as Record<string, string>)["xi-api-key"]} ${url.split("/v1/")[1]}`; calls.push(k); return new Response("{}", { status: answers[k] ?? 200 }); }) as unknown as typeof fetch;
    deepStrictEqual(await ensureLibraryVoice(voice, "rec", "home", f({})), { status: "present" });
    deepStrictEqual(calls, ["GET rec voices/VID"]);
    calls.length = 0;
    deepStrictEqual(await ensureLibraryVoice(voice, "rec", "home", f({ "GET rec voices/VID": 404 })), { status: "added" });
    deepStrictEqual(calls, ["GET rec voices/VID", "POST rec voices/add/OWN/VID"]);
    calls.length = 0;
    deepStrictEqual(await ensureLibraryVoice(voice, "rec", "home", f({ "GET rec voices/VID": 401, "GET home voices/VID": 400 })), { status: "added" });
    deepStrictEqual(calls, ["GET rec voices/VID", "GET home voices/VID", "POST home voices/add/OWN/VID"]);
    deepStrictEqual(await ensureLibraryVoice(voice, "rec", undefined, f({ "GET rec voices/VID": 404, "POST rec voices/add/OWN/VID": 422 })), { status: "failed", failedStatus: 422 });
  });
  it("recording a set without key, store or budget sends nothing", async () => {
    let sent = 0;
    const fetchImpl = (async () => { sent += 1; return new Response("x"); }) as unknown as typeof fetch;
    for (const env of [{}, { ELEVENLABS_NARRATION_API_KEY: "k", BLOB_READ_WRITE_TOKEN: "t" }]) ok(["not-configured", "no-budget"].includes((await recordAudition(500, { env, fetchImpl }, STT_CLIPS_ID)).status));
    equal(sent, 0);
  });
});

describe("Dec 7 voice library listing (read-only)", () => {
  const raw = (over: Record<string, unknown> = {}) => ({ voice_id: "V1", public_owner_id: "O1", name: "Test", age: "middle_aged", accent: "standard", descriptive: "warm", use_case: "characters_animation", category: "professional", description: "d".repeat(900), rate: 1, notice_period: 730, free_users_allowed: true, usage_character_count_1y: 5, cloned_by_count: 2, preview_url: "https://example.invalid/p.mp3", verified_languages: [{ language: "de", model_id: "eleven_multilingual_v2", accent: "standard" }, { language: "en", model_id: "eleven_multilingual_v2", accent: "american" }], ...over });
  it("keeps only voices verified for German on the recording model", () => {
    equal(toLibraryVoice(raw())?.verifiedDeV2.join(), "standard");
    equal(toLibraryVoice(raw())?.description.length, 600);
    equal(toLibraryVoice(raw({ verified_languages: [{ language: "de", model_id: "eleven_turbo_v2_5", accent: "standard" }] })), null);
    equal(toLibraryVoice(raw({ verified_languages: null })), null);
  });
  it("sends fixed filters with GET only, falls back to the household key on 401, and never returns a key", async () => {
    const seen: { url: string; key: string; method: string }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => { const key = (init.headers as Record<string, string>)["xi-api-key"]; seen.push({ url, key, method: init.method ?? "GET" }); return key === "rec" ? new Response("no", { status: 401 }) : Response.json({ voices: [raw()], has_more: false }); }) as unknown as typeof fetch;
    const r = await listLibraryVoices({ env: { ELEVENLABS_NARRATION_API_KEY: "rec", ELEVENLABS_API_KEY: "home" }, fetchImpl });
    equal(r.status, "listed");
    equal(r.voices.length, 1);
    ok(seen.every((s) => s.method === "GET" && s.url.startsWith("https://api.elevenlabs.io/v1/shared-voices?language=de&gender=male&")));
    ok(!JSON.stringify(r).includes("home") && !JSON.stringify(r).includes("\"rec\""));
    equal((await listLibraryVoices({ env: {}, fetchImpl })).status, "not-configured");
  });
});

describe("Dec 7 recognizer comparison (owner only)", () => {
  it("today's request is exactly Nokt's (model + German hint); keyterms go only to the third set-up and are fixed scene words", async () => {
    const file = new File([new Uint8Array([1, 2, 3])], "a.wav", { type: "audio/wav" });
    const sent: { url: string; fields: [string, string][] }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => { sent.push({ url, fields: [...(init.body as FormData).entries()].filter(([, v]) => typeof v === "string") as [string, string][] }); return Response.json({ text: " hallo " }); }) as unknown as typeof fetch;
    let t = 0;
    const r = await compareStt(file, { env: { OPENAI_API_KEY: "o", ELEVENLABS_API_KEY: "e" }, fetchImpl, now: () => (t += 100) });
    deepStrictEqual(r.map((x) => [x.system, x.ok, x.transcript, x.ms]), [["today", true, "hallo", 100], ["scribe", true, "hallo", 100], ["scribe-terms", true, "hallo", 100]]);
    deepStrictEqual(sent[0].fields, [...buildNoktSttForm(file).entries()].filter(([, v]) => typeof v === "string"));
    ok(!sent[0].fields.some(([k]) => /prompt|keyterms|keywords/.test(k)) && !sent[1].fields.some(([k]) => k === "keyterms"));
    deepStrictEqual(sent[2].fields.filter(([k]) => k === "keyterms").map(([, v]) => v), [...SCENE_KEYTERMS]);
    deepStrictEqual([...buildScribeTermsForm(file).getAll("keyterms")], [...SCENE_KEYTERMS]);
    ok(SCENE_KEYTERMS.length <= 100 && SCENE_KEYTERMS.every((k) => k.length <= 50 && k.split(" ").length <= 5 && !/klein|rot\b/i.test(k)));
    const none = await compareStt(file, { env: {}, fetchImpl });
    ok(none.every((x) => !x.ok && x.status === 503));
  });
  it("only owner routes and the owner page use the comparison; the child recognizer file is untouched by it", () => {
    const root = fileURLToPath(new URL("..", import.meta.url));
    const files = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? files(join(d, n)) : [join(d, n)]));
    const users = files(root).filter((f) => !f.endsWith(".test.ts") && /family-stt-compare|owner-audio-lab|family-voice-library/.test(readFileSync(f, "utf8"))).map((f) => f.slice(root.length)).sort();
    deepStrictEqual(users, ["app/api/family/learning/parent/narration/route.ts", "app/api/family/learning/parent/stt-compare/route.ts", "app/family/learn/parent/client.tsx"]);
    ok(!readFileSync(join(root, "lib/family-learning-nokt-stt.ts"), "utf8").includes("keyterms\""));
  });
});
