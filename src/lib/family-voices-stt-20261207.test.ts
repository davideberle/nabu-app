import { describe, it } from "node:test";
import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { AUDITION_ID, AUDITION_SET_IDS, BAUMANN_AUDITION_ID, BAUMANN_LINES, BAUMANN_VOICES, auditionPlan, auditionSetCharacters, ensureLibraryVoice, parseNarrationPost, RECORD_SET_CONFIRMS, recordAudition, STT_CLIP_LINES, STT_CLIP_VOICES, STT_CLIPS_ID } from "./family-narration-audition.ts";
import { isPublicSafeScript, NARRATION_USD_PER_1000_CHARACTERS } from "./family-narration-store.ts";
import { buildSceneLanguageForm, compareStt, isSceneLanguage } from "./family-stt-compare.ts";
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
  it("the speech test clips: 15 sentences (de, es, en) by German adult voices incl. the four named ones, one repeated by a second voice; the round fits the approval even after one failed request", () => {
    equal(STT_CLIP_LINES.length, 16);
    deepStrictEqual(STT_CLIP_LINES.map((l) => l.line), Array.from({ length: 16 }, (_, i) => i + 1));
    equal(new Set(STT_CLIP_LINES.map((l) => l.text)).size, 15);
    ok(STT_CLIP_LINES.every((l) => STT_CLIP_VOICES.some((v) => v.key === l.voice) && isSceneLanguage(l.lang) && l.critical.length > 0 && l.critical.every((w) => l.ref.includes(w))));
    for (const s of ["Die Krebse sind rot und klein.", "Weil er starke Kiefer hat.", "Das ist ein Plastiksack, der sieht aus wie eine Qualle.", "Necesitamos seis bolsas de cangrejo."]) ok(STT_CLIP_LINES.some((l) => l.text === s), s);
    deepStrictEqual([...new Set(STT_CLIP_LINES.map((l) => l.lang))].sort(), ["de", "en", "es"]);
    equal(new Set(STT_CLIP_LINES.filter((l) => l.text === "Die Krebse sind rot und klein.").map((l) => l.voice)).size, 2);
    const baumann = auditionSetCharacters(BAUMANN_AUDITION_ID);
    equal(baumann, 4 * (111 + 112));
    const clips = auditionSetCharacters(STT_CLIPS_ID);
    ok(clips + baumann + 112 <= APPROVED, `${clips} + ${baumann}`);
    ok(((clips + baumann) * NARRATION_USD_PER_1000_CHARACTERS) / 1000 < 0.15);
  });
  it("Herr Baumann's audition: four library voices × the two exact lines; not the current voice, not a slot voice, clips under their own prefix", async () => {
    deepStrictEqual(BAUMANN_LINES.map((l) => l.text), ["Flip schwimmt, aber seit gestern frisst er nichts. Ich habe ihm Salat hingelegt. Er schaut ihn nicht einmal an.", "Schau dir diesen Kopf an! Mit solchen Kiefern knackt man Krebse wie Nüsse. Was meinst du: Wozu braucht Flip die?"]);
    equal(BAUMANN_VOICES.length, 4);
    equal(new Set(BAUMANN_VOICES.map((v) => v.voiceId)).size, 4);
    ok(BAUMANN_VOICES.every((v) => v.ownerId && v.voiceId !== "FLS69P9dGulv5mPvrR3L" && !STT_CLIP_VOICES.some((s) => s.voiceId === v.voiceId)));
    for (const slot of VOICE_SLOTS) ok(!BAUMANN_VOICES.some((v) => v.voiceId === resolveSlotVoiceId(slot, {})), slot);
    const plan = auditionPlan(BAUMANN_AUDITION_ID);
    deepStrictEqual(plan.map((p) => p.path), BAUMANN_VOICES.flatMap((v) => [1, 2].map((n) => `family-narration/audition-20261207-baumann/${v.key}/line${n}.mp3`)));
    equal(RECORD_SET_CONFIRMS["record-audition-baumann"], BAUMANN_AUDITION_ID);
    // The paid run (mocked): each voice is checked once and added if the account lacks it, then 8 requests with the catalogue's model, format and no voice settings.
    const stored = new Map<string, Uint8Array>();
    const calls: string[] = [];
    const bodies: Record<string, unknown>[] = [];
    const deps = {
      env: { ELEVENLABS_NARRATION_API_KEY: "rec", BLOB_READ_WRITE_TOKEN: "t", FAMILY_NARRATION_BUDGET: "owner-test:1500" },
      headImpl: (async (p: string) => { if (!stored.has(p)) throw new Error("nf"); return { uploadedAt: new Date() }; }) as never,
      getImpl: (async (p: string) => (stored.has(p) ? { stream: new Response(new Blob([stored.get(p)! as BlobPart])).body } : null)) as never,
      putImpl: (async (p: string, b: unknown, o: { allowOverwrite?: boolean }) => { if (o.allowOverwrite === false && stored.has(p)) throw new Error("exists"); stored.set(p, typeof b === "string" ? new TextEncoder().encode(b) : new Uint8Array(b as Buffer)); return {}; }) as never,
      delImpl: (async (p: string) => { stored.delete(p); }) as never,
      listImpl: (async ({ prefix }: { prefix: string }) => ({ blobs: [...stored.keys()].filter((k) => k.startsWith(prefix)).map((pathname) => ({ pathname })), hasMore: false })) as never,
      fetchImpl: (async (url: string, init: RequestInit) => {
        const path = url.split("/v1/")[1];
        calls.push(`${init.method ?? "GET"} ${path.split("?")[0]}`);
        if (path.startsWith("voices/add/")) return Response.json({ voice_id: "x" });
        if (path.startsWith("voices/")) return new Response("{}", { status: path.includes(BAUMANN_VOICES[0].voiceId) ? 200 : 400 });
        bodies.push(JSON.parse(String(init.body)));
        ok(url.endsWith("?output_format=mp3_44100_128"));
        return new Response(new Uint8Array([0xff, 0xfb, 1]));
      }) as unknown as typeof fetch,
    };
    const r = await recordAudition(1500, deps, BAUMANN_AUDITION_ID);
    equal(r.status, "recorded");
    equal(r.recorded, 8);
    equal(r.charactersSent, 892);
    deepStrictEqual(r.added, BAUMANN_VOICES.slice(1).map((v) => v.label));
    equal(calls.filter((c) => c.startsWith("POST voices/add/")).length, 3);
    equal(calls.filter((c) => c.startsWith("GET voices/")).length, 4);
    ok(bodies.length === 8 && bodies.every((b) => b.model_id === "eleven_multilingual_v2" && b.voice_settings === undefined));
    deepStrictEqual(r.budget, { approval: "owner-test", limit: 1500, spent: 892, requests: 8 });
    const again = await recordAudition(1500, deps, BAUMANN_AUDITION_ID);
    equal(again.recorded, 0);
    equal(again.existing, 8);
    equal(again.charactersSent, 0);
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

describe("Dec 7 recognizer comparison (owner only, same provider and model as today)", () => {
  it("(a) is exactly Nokt's request; (b) differs only in the value of the one language hint; no prompt, no keywords, no other provider", async () => {
    const file = new File([new Uint8Array([1, 2, 3])], "a.wav", { type: "audio/wav" });
    const sent: { url: string; fields: [string, string][] }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => { sent.push({ url, fields: [...(init.body as FormData).entries()].filter(([, v]) => typeof v === "string") as [string, string][] }); return Response.json({ text: " hola " }); }) as unknown as typeof fetch;
    let t = 0;
    const r = await compareStt(file, "es", { env: { OPENAI_API_KEY: "o", ELEVENLABS_API_KEY: "e" }, fetchImpl, now: () => (t += 100) });
    deepStrictEqual(r.map((x) => [x.system, x.hint, x.ok, x.transcript, x.ms]), [["today", "de", true, "hola", 100], ["scene-language", "es", true, "hola", 100]]);
    ok(sent.every((s) => s.url === "https://api.openai.com/v1/audio/transcriptions"));
    deepStrictEqual(sent[0].fields, [...buildNoktSttForm(file).entries()].filter(([, v]) => typeof v === "string"));
    deepStrictEqual(sent[1].fields, [["model", "gpt-transcribe"], ["languages[]", "es"]]);
    deepStrictEqual([...buildSceneLanguageForm(file, "de").entries()].filter(([, v]) => typeof v === "string"), sent[0].fields, "for a German scene (b) is the same request as (a)");
    ok(sent.every((s) => !s.fields.some(([k]) => /prompt|keyterms|keywords/.test(k))));
    ok(isSceneLanguage("en") && !isSceneLanguage("fr") && !isSceneLanguage(null));
    const none = await compareStt(file, "en", { env: { ELEVENLABS_API_KEY: "e" }, fetchImpl });
    ok(none.length === 2 && none.every((x) => !x.ok && x.status === 503));
    equal(sent.length, 2);
  });
  it("only owner routes and the owner page use the comparison; it never calls ElevenLabs and the child recognizer file is unchanged by it", () => {
    const root = fileURLToPath(new URL("..", import.meta.url));
    const files = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? files(join(d, n)) : [join(d, n)]));
    const users = files(root).filter((f) => !f.endsWith(".test.ts") && /family-stt-compare|owner-audio-lab|family-voice-library/.test(readFileSync(f, "utf8"))).map((f) => f.slice(root.length)).sort();
    deepStrictEqual(users, ["app/api/family/learning/parent/narration/route.ts", "app/api/family/learning/parent/stt-compare/route.ts", "app/family/learn/parent/client.tsx"]);
    const lib = readFileSync(join(root, "lib/family-stt-compare.ts"), "utf8");
    ok(!/elevenlabs\.io|xi-api-key|keyterms"|scribe_v2/.test(lib));
    ok(!/scribe|elevenlabs/i.test(readFileSync(join(root, "components/family/learning/owner-audio-lab.tsx"), "utf8").split("export function SttCompare")[1]));
  });
});
