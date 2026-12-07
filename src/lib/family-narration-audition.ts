// ---------------------------------------------------------------------------------------------------------------------
// Owner-only German voice audition (Nov 18 round, 2026-11-18). David finds the current de-female narration voice flat; before
// any re-recording he picks a new one by ear. This module records a FIXED, compiled list — four native German library voices ×
// two fixed lines in Gärtnerin Ida's voice (Isabel's Visit 5 «Die Vögel ziehen ein») — once, with the same model, output
// format, recording-only key, global lock and owner budget ledger as the catalogue preparation in `family-narration-store.ts`.
//
// - Nothing in the request selects a voice or a text: the route passes only the character cap.
// - Clips live under their own prefix `family-narration/audition-20261118/<voice key>/line<n>.mp3`, which no child route reads
//   (child clips are `family-narration/<12 hex>/<catalogue line id>.mp3`, served by catalogue id only). The audition voices are
//   not in the voice registry, so they can never speak a child-facing line unless the owner later sets a slot to one of them.
// - Idempotent: an existing clip is never paid for again; it is read back and returned with the new ones.
// This module reads `process.env` and must never be imported by a client component or a child route.
// ---------------------------------------------------------------------------------------------------------------------

import { randomBytes } from "node:crypto";
import { del, get, head, put } from "@vercel/blob";
import { acquireLock, budgetSpent, exists, isPublicSafeScript, ledgerPrefix, MAX_PREPARE_CHARACTERS, NARRATION_KEY_ENV, NARRATION_OUTPUT_FORMAT, NARRATION_TTS_MODEL_ID, narrationBudget, PREPARE_LOCK, type StoreDeps } from "./family-narration-store.ts";

export const AUDITION_ID = "audition-20261118";

/** The four candidates (native German, standard accent, verified for German on eleven_multilingual_v2, female). Fixed. */
export const AUDITION_VOICES: readonly { readonly key: string; readonly label: string; readonly voiceId: string }[] = Object.freeze([
  Object.freeze({ key: "annika", label: "Annika", voiceId: "ViKqgJNeCiWZlYgHiAOO" }),
  Object.freeze({ key: "emilia", label: "Emilia", voiceId: "ghgFyr7gmpr57xyTgX9q" }),
  Object.freeze({ key: "ela", label: "Ela", voiceId: "NE7AIW5DoJ7lUosXV2KR" }),
  Object.freeze({ key: "sabrina", label: "Sabrina", voiceId: "cqPdIo76zSHFDcSZpFov" }),
]);

/** Ida, Isabel's Visit 5 (not in the catalogue yet): one narrative line, one question. Swiss spelling, no child names. */
export const AUDITION_LINES: readonly { readonly line: 1 | 2; readonly text: string }[] = Object.freeze([
  Object.freeze({ line: 1 as const, text: "Schau mal! Die Rotkehlchen sind eingezogen. Jetzt haben sie bestimmt Hunger." }),
  Object.freeze({ line: 2 as const, text: "Wie viele Körner sind das? Zähl mit mir: zehn, zwanzig, dreissig …" }),
]);

/**
 * Nov 18, afternoon (David picked Sabrina, "but slower"): ONE extra fixed clip — Sabrina, line 1, with the provider's own speed
 * setting 0.85 (played at 1.0) — to compare with the app's 0.85 playback of her normal clip. Fixed like the rest: nothing from the
 * request selects it. Her stored voice settings are read first (free) so only the speed differs from her normal clip.
 */
export const AUDITION_SLOW = Object.freeze({ key: "sabrina-speed085", label: "Sabrina (Tempo 0.85)", voiceId: "cqPdIo76zSHFDcSZpFov", line: 1 as const, speed: 0.85 });

/** Characters one full audition sends (each line once per voice, plus the one slow clip): the cost basis. */
export const AUDITION_CHARACTERS = AUDITION_VOICES.length * AUDITION_LINES.reduce((n, l) => n + l.text.length, 0) + AUDITION_LINES[0].text.length;

export const auditionClipPathname = (voiceKey: string, line: number) => `family-narration/${AUDITION_ID}/${voiceKey}/line${line}.mp3`;

// ---------------------------------------------------------------------------------------------------------------------
// Dec 7, 2026 (owner approval 15:28, «New voices, you choose» / «Try better speech recognition»): further FIXED sets, recorded
// by the same function with the same key, lock, ledger, model and output format. Each set has its own store prefix
// `family-narration/<set id>/<voice key>/line<n>.mp3` (never the 12-hex folder of a child clip) and its own `confirm` word.
// - `stt-clips-20261207`: synthetic ADULT library voices reading fixed sentences of the kind a child says in Visit 12 — test
//   material for the offline recognizer comparison (scripts/stt-compare.mjs). No child audio exists or is created.
// A voice with `ownerId` is a shared library voice: if the account does not hold it yet it is added first (free, ids unchanged).
// ---------------------------------------------------------------------------------------------------------------------

export type AuditionVoice = { readonly key: string; readonly label: string; readonly voiceId: string; readonly ownerId?: string };
export type AuditionPlanItem = { voice: AuditionVoice; line: number; text: string; path: string; speed?: number };

export const STT_CLIPS_ID = "stt-clips-20261207";
/** Three adult library voices already in the account: a young-sounding one, an adult woman, an adult man. */
export const STT_CLIP_VOICES: readonly AuditionVoice[] = Object.freeze([
  Object.freeze({ key: "emilia", label: "Emilia (jung)", voiceId: "ghgFyr7gmpr57xyTgX9q" }),
  Object.freeze({ key: "sabrina", label: "Sabrina", voiceId: "cqPdIo76zSHFDcSZpFov" }),
  Object.freeze({ key: "houssin", label: "Houssin", voiceId: "FLS69P9dGulv5mPvrR3L" }),
]);
/**
 * Fifteen short sentences of the kind a child says in Visit 12: nine German (two Swiss-German-ish, two with «ähm»), four Spanish,
 * two English — all spoken by GERMAN voices, like a German-speaking child talking to Rosa or June. `lang` is the language of the
 * scene's character; `ref` is what a correct transcript says (for the dialect lines: the Standard German meaning); `critical` are
 * the task words that must come through. One voice each; the sentence that went wrong in Visit 12 has a second voice (line 16).
 */
export const STT_CLIP_LINES: readonly { readonly line: number; readonly voice: string; readonly lang: "de" | "es" | "en"; readonly text: string; readonly ref: string; readonly critical: readonly string[] }[] = Object.freeze(([
  { line: 1, voice: "emilia", lang: "de", text: "Die Krebse sind rot und klein.", ref: "Die Krebse sind rot und klein.", critical: ["Krebse", "rot", "klein"] },
  { line: 2, voice: "emilia", lang: "de", text: "Weil er starke Kiefer hat.", ref: "Weil er starke Kiefer hat.", critical: ["Kiefer"] },
  { line: 3, voice: "sabrina", lang: "de", text: "Das ist ein Plastiksack, der sieht aus wie eine Qualle.", ref: "Das ist ein Plastiksack, der sieht aus wie eine Qualle.", critical: ["Plastiksack", "Qualle"] },
  { line: 4, voice: "emilia", lang: "es", text: "Necesitamos seis bolsas de cangrejo.", ref: "Necesitamos seis bolsas de cangrejo.", critical: ["seis", "bolsas", "cangrejo"] },
  { line: 5, voice: "emilia", lang: "de", text: "Ähm, Flip frisst, ähm, keinen Salat.", ref: "Flip frisst keinen Salat.", critical: ["Flip", "Salat"] },
  { line: 6, voice: "houssin", lang: "de", text: "Er frisst Quallen und Seegras.", ref: "Er frisst Quallen und Seegras.", critical: ["Quallen", "Seegras"] },
  { line: 7, voice: "sabrina", lang: "de", text: "Das isch en Plastiksack, kei Qualle.", ref: "Das ist ein Plastiksack, keine Qualle.", critical: ["Plastiksack", "Qualle"] },
  { line: 8, voice: "houssin", lang: "de", text: "Er het starchi Chiefer.", ref: "Er hat starke Kiefer.", critical: ["Kiefer"] },
  { line: 9, voice: "emilia", lang: "de", text: "Ähm, ich weiss es nicht genau.", ref: "Ich weiss es nicht genau.", critical: ["nicht"] },
  { line: 10, voice: "sabrina", lang: "es", text: "La bomba no funciona.", ref: "La bomba no funciona.", critical: ["bomba"] },
  { line: 11, voice: "houssin", lang: "es", text: "La tortuga come medusas.", ref: "La tortuga come medusas.", critical: ["tortuga", "medusas"] },
  { line: 12, voice: "emilia", lang: "es", text: "Hay seis cangrejos rojos.", ref: "Hay seis cangrejos rojos.", critical: ["seis", "cangrejos"] },
  { line: 13, voice: "sabrina", lang: "en", text: "The turtle eats crabs.", ref: "The turtle eats crabs.", critical: ["turtle", "crabs"] },
  { line: 14, voice: "emilia", lang: "en", text: "It looks like a jellyfish.", ref: "It looks like a jellyfish.", critical: ["jellyfish"] },
  { line: 15, voice: "houssin", lang: "de", text: "Die Schere vom Krebs ist stark.", ref: "Die Schere vom Krebs ist stark.", critical: ["Schere", "Krebs"] },
  { line: 16, voice: "houssin", lang: "de", text: "Die Krebse sind rot und klein.", ref: "Die Krebse sind rot und klein.", critical: ["Krebse", "rot", "klein"] },
] as const).map((l) => Object.freeze({ ...l, critical: Object.freeze([...l.critical]) })));

// - `audition-20261207-baumann`: four candidates for Herr Baumann (`de-male`; the current voice was chosen from a catalogue text and
//   never heard by a person). Native German, standard accent, male, middle-aged, verified by the provider for German on
//   eleven_multilingual_v2, normal rate, 730 days notice; picked from the library listing of Dec 7 for warmth and liveliness.
//   Shared library voices: each is added to the account on first use (`ownerId` is the public library owner, not a secret).
//   Nothing sets a slot to any of them; the `de-male` slot and every catalogue line stay as they are until the owner picks by ear.
export const BAUMANN_AUDITION_ID = "audition-20261207-baumann";
export const BAUMANN_VOICES: readonly AuditionVoice[] = Object.freeze([
  Object.freeze({ key: "friedrich", label: "Friedrich", voiceId: "bAAz5y4ZSKSCyHabW1uF", ownerId: "84170eba2e50e0df575fca41c02e69d51200016cc292e0f433bb2b37cea28126" }),
  Object.freeze({ key: "mike", label: "Mike", voiceId: "vYorH5iVh5bdZgV1vvMz", ownerId: "a69815e6060f42e38851ae0c85196ac887e7f7b3e68cafa104ce75f921b490ee" }),
  Object.freeze({ key: "balduin", label: "Balduin", voiceId: "MzaJzH0gLKidleb8yHZ2", ownerId: "84170eba2e50e0df575fca41c02e69d51200016cc292e0f433bb2b37cea28126" }),
  Object.freeze({ key: "helmut", label: "Helmut", voiceId: "OwYx4Jd2f6DQax9m8SVa", ownerId: "46b55935b024621e2e6a3bb750f25fe73db4e96b222f09b6f0825d3d9109ea82" }),
]);
/** Herr Baumann, Santiago's Visit 12 (one narrative line, one question). Swiss spelling, no child names. */
export const BAUMANN_LINES: readonly { readonly line: 1 | 2; readonly text: string }[] = Object.freeze([
  Object.freeze({ line: 1 as const, text: "Flip schwimmt, aber seit gestern frisst er nichts. Ich habe ihm Salat hingelegt. Er schaut ihn nicht einmal an." }),
  Object.freeze({ line: 2 as const, text: "Schau dir diesen Kopf an! Mit solchen Kiefern knackt man Krebse wie Nüsse. Was meinst du: Wozu braucht Flip die?" }),
]);

export const AUDITION_SET_IDS = [AUDITION_ID, STT_CLIPS_ID, BAUMANN_AUDITION_ID] as const;
export type AuditionSetId = (typeof AUDITION_SET_IDS)[number];
export const isAuditionSetId = (v: unknown): v is AuditionSetId => typeof v === "string" && (AUDITION_SET_IDS as readonly string[]).includes(v);
export const setClipPathname = (setId: AuditionSetId, voiceKey: string, line: number) => `family-narration/${setId}/${voiceKey}/line${line}.mp3`;

/** The fixed plan of a set, in recording order. */
export function auditionPlan(setId: AuditionSetId): AuditionPlanItem[] {
  if (setId === STT_CLIPS_ID) return STT_CLIP_LINES.map((l) => ({ voice: STT_CLIP_VOICES.find((v) => v.key === l.voice)!, line: l.line, text: l.text, path: setClipPathname(setId, l.voice, l.line) }));
  if (setId === BAUMANN_AUDITION_ID) return BAUMANN_VOICES.flatMap((v) => BAUMANN_LINES.map((l) => ({ voice: v, line: l.line as number, text: l.text, path: setClipPathname(setId, v.key, l.line) })));
  return [
    ...AUDITION_VOICES.flatMap((v) => AUDITION_LINES.map((l) => ({ voice: v, line: l.line as number, text: l.text, path: auditionClipPathname(v.key, l.line) }))),
    { voice: AUDITION_SLOW, line: AUDITION_SLOW.line, text: AUDITION_LINES[0].text, path: auditionClipPathname(AUDITION_SLOW.key, AUDITION_SLOW.line), speed: AUDITION_SLOW.speed },
  ];
}
export const auditionSetCharacters = (setId: AuditionSetId) => auditionPlan(setId).reduce((n, p) => n + p.text.length, 0);
/** Owner page titles (German) of the sets that can be listened to there. */
export const AUDITION_SET_TITLES: Record<AuditionSetId, string> = { [AUDITION_ID]: "Ida (18. November)", [STT_CLIPS_ID]: "Testsätze Spracherkennung (künstliche Erwachsenenstimmen)", [BAUMANN_AUDITION_ID]: "Herr Baumann — vier Stimmen zur Auswahl (7. Dezember)" };

/** One stored clip of a fixed set, for the owner page. Null when the set/voice/line is not in the compiled plan or not recorded. */
export async function readAuditionClip(setId: AuditionSetId, voiceKey: string, line: number, deps: StoreDeps = {}): Promise<Buffer | null> {
  const token = (deps.env ?? process.env).BLOB_READ_WRITE_TOKEN;
  const item = auditionPlan(setId).find((p) => p.voice.key === voiceKey && p.line === line);
  if (!token || !item) return null;
  return readClip(item.path, token, deps);
}
/** The compiled plan of a set with what is recorded (no ids, no key): the owner page's list. */
export async function auditionSetStatus(setId: AuditionSetId, deps: StoreDeps = {}): Promise<{ voiceKey: string; label: string; line: number; text: string; recorded: boolean }[]> {
  const token = (deps.env ?? process.env).BLOB_READ_WRITE_TOKEN;
  return Promise.all(auditionPlan(setId).map(async (p) => ({ voiceKey: p.voice.key, label: p.voice.label, line: p.line, text: p.text, recorded: !!token && (await exists(p.path, token, deps.headImpl ?? head)) })));
}

// ---------------------------------------------------------------------------------------------------------------------
// The POST body of the owner narration route, strict: exactly `confirm` and `maxCharacters`, nothing else (no text, no voice).
// ---------------------------------------------------------------------------------------------------------------------

/** `confirm` word → fixed set, for the sets added after Nov 18 (the Nov 18 set keeps its word `record-audition`). */
export const RECORD_SET_CONFIRMS = { "record-stt-clips": STT_CLIPS_ID, "record-audition-baumann": BAUMANN_AUDITION_ID } as const satisfies Record<string, AuditionSetId>;
export type RecordSetConfirm = keyof typeof RECORD_SET_CONFIRMS;
const isRecordSetConfirm = (v: unknown): v is RecordSetConfirm => typeof v === "string" && Object.hasOwn(RECORD_SET_CONFIRMS, v);
export type NarrationPost = { mode: "prepare-narration" | "record-audition" | RecordSetConfirm; maxCharacters: number } | { mode: "plan-narration" } | { mode: "list-library-voices" };
export function parseNarrationPost(body: unknown): { ok: true; value: NarrationPost } | { ok: false; error: string } {
  if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).some((k) => k !== "confirm" && k !== "maxCharacters")) return { ok: false, error: "Body accepts exactly confirm and maxCharacters (no text: only the reviewed catalogue is ever recorded)" };
  const { confirm, maxCharacters } = body as Record<string, unknown>;
  // The FREE dry run (Nov 18): exactly `{ confirm: "plan-narration" }` — no cap, since nothing is sent.
  if (confirm === "plan-narration") return Object.keys(body).length === 1 ? { ok: true, value: { mode: "plan-narration" } } : { ok: false, error: "plan-narration accepts only confirm" };
  // The FREE, read-only voice-library listing (Dec 7): fixed filters, nothing from the request.
  if (confirm === "list-library-voices") return Object.keys(body).length === 1 ? { ok: true, value: { mode: "list-library-voices" } } : { ok: false, error: "list-library-voices accepts only confirm" };
  if (confirm !== "prepare-narration" && confirm !== "record-audition" && !isRecordSetConfirm(confirm)) return { ok: false, error: "confirm must be \"prepare-narration\"" };
  if (typeof maxCharacters !== "number" || !Number.isInteger(maxCharacters) || maxCharacters < 1 || maxCharacters > MAX_PREPARE_CHARACTERS) return { ok: false, error: `maxCharacters must be an integer between 1 and ${MAX_PREPARE_CHARACTERS}` };
  return { ok: true, value: { mode: confirm, maxCharacters } };
}

// ---------------------------------------------------------------------------------------------------------------------
// The paid run.
// ---------------------------------------------------------------------------------------------------------------------

export type AuditionClip = { label: string; line: number; characters: number; status: "recorded" | "existing" | "not-recorded"; audioBase64?: string };
export type AuditionResult = {
  status: "recorded" | "not-configured" | "no-budget" | "budget-unavailable" | "budget-reached" | "busy" | "cap-reached" | "upstream-failed" | "store-failed";
  recorded: number;
  existing: number;
  charactersSent: number;
  failedStatus?: number;
  /** Labels of shared library voices this run added to the account (free). */
  added?: string[];
  budget?: { approval: string; limit: number; spent: number; requests: number };
  /** One entry per fixed (voice, line), in list order: label + line number + characters + status (+ the MP3 as base64). */
  clips: AuditionClip[];
};

/**
 * Is a shared library voice usable by the account? A free GET; if the account does not hold it, one free POST adds it under its
 * label (the voice id does not change). Tried with the recording key first, then — only if that key may not manage voices — with
 * the household key. Never logs or returns a key.
 */
export async function ensureLibraryVoice(voice: AuditionVoice, recordingKey: string, householdKey: string | undefined, doFetch: typeof fetch): Promise<{ status: "present" | "added" | "failed"; failedStatus?: number }> {
  let last = 0;
  for (const k of [recordingKey, householdKey]) {
    if (!k) continue;
    try {
      const have = await doFetch(`https://api.elevenlabs.io/v1/voices/${voice.voiceId}`, { headers: { "xi-api-key": k, Accept: "application/json" } });
      if (have.ok) return { status: "present" };
      last = have.status;
      if (have.status === 401 || have.status === 403) continue;
      const add = await doFetch(`https://api.elevenlabs.io/v1/voices/add/${voice.ownerId}/${voice.voiceId}`, { method: "POST", headers: { "xi-api-key": k, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ new_name: voice.label }) });
      if (add.ok) return { status: "added" };
      last = add.status;
      if (add.status !== 401 && add.status !== 403) break;
    } catch {
      last = 0;
      break;
    }
  }
  return { status: "failed", failedStatus: last };
}

async function readClip(pathname: string, token: string, deps: StoreDeps): Promise<Buffer | null> {
  try {
    const res = await (deps.getImpl ?? get)(pathname, { access: "public", token });
    if (!res || !("stream" in res) || !res.stream) return null;
    return Buffer.from(await new Response(res.stream as ReadableStream<Uint8Array>).arrayBuffer());
  } catch {
    return null;
  }
}

/**
 * Owner-run, PAID (≈ AUDITION_CHARACTERS characters once): records the fixed audition list. Same guarantees as
 * `prepareNarration`: global lock, every request reserved in the owner ledger BEFORE it is sent, first failure stops the run
 * (no retry), existing clips are skipped (never paid twice). Never logs or returns the key, a voice id or the texts.
 */
export async function recordAudition(maxCharacters: number, deps: StoreDeps = {}, setId: AuditionSetId = AUDITION_ID): Promise<AuditionResult> {
  const env = deps.env ?? process.env;
  const token = env.BLOB_READ_WRITE_TOKEN;
  const key = env[NARRATION_KEY_ENV];
  const cap = Math.max(0, Math.min(maxCharacters, MAX_PREPARE_CHARACTERS));
  const plan = auditionPlan(setId);
  const clips: AuditionClip[] = plan.map((p) => ({ label: p.voice.label, line: p.line, characters: p.text.length, status: "not-recorded" }));
  const base = { recorded: 0, existing: 0, charactersSent: 0, clips };
  // Defence in depth: the fixed lines are public-safe by construction (a test pins it).
  if (!plan.every((p) => isPublicSafeScript(p.text))) return { status: "not-configured", ...base };
  if (!token || !key) return { status: "not-configured", ...base };
  const budget = narrationBudget(env);
  if (!budget) return { status: "no-budget", ...base };
  if (!(await acquireLock(token, deps))) return { status: "busy", ...base };
  try {
    const before = await budgetSpent(budget.approval, token, deps);
    if (!before) return { status: "budget-unavailable", ...base };
    let spent = before.characters;
    let requests = before.requests;
    let recorded = 0;
    let existing = 0;
    let sent = 0;
    const ensured = new Set<string>();
    const added: string[] = [];
    const out = (status: AuditionResult["status"], extra: Partial<AuditionResult> = {}): AuditionResult => ({ status, recorded, existing, charactersSent: sent, budget: { approval: budget.approval, limit: budget.characters, spent, requests }, clips, ...(added.length ? { added } : {}), ...extra });
    for (const [i, p] of plan.entries()) {
      if (await exists(p.path, token, deps.headImpl ?? head)) {
        const bytes = await readClip(p.path, token, deps);
        if (bytes) clips[i] = { ...clips[i], status: "existing", audioBase64: bytes.toString("base64") };
        existing += 1;
        continue;
      }
      if (sent + p.text.length > cap) return out("cap-reached");
      if (spent + p.text.length > budget.characters) return out("budget-reached");
      // A shared library voice the account does not hold yet is added first (free; once per voice and run).
      if (p.voice.ownerId && !ensured.has(p.voice.voiceId)) {
        const state = await ensureLibraryVoice(p.voice, key, env.ELEVENLABS_API_KEY, deps.fetchImpl ?? fetch);
        if (state.status !== "present" && state.status !== "added") return out("upstream-failed", { failedStatus: state.failedStatus, added });
        if (state.status === "added") added.push(p.voice.label);
        ensured.add(p.voice.voiceId);
      }
      // Reserve BEFORE sending: whatever happens to the request, it is counted.
      try {
        await (deps.putImpl ?? put)(`${ledgerPrefix(budget.approval)}${String((deps.now ?? Date.now)()).padStart(14, "0")}-${randomBytes(4).toString("hex")}-${setId}-${p.voice.key}-line${p.line}-${p.text.length}.txt`, String(p.text.length), { access: "public", contentType: "text/plain", allowOverwrite: false, addRandomSuffix: false, token });
      } catch {
        return out("budget-unavailable");
      }
      spent += p.text.length;
      requests += 1;
      sent += p.text.length;
      let res: Response;
      try {
        // The slow clip: the voice's own stored settings (free read) with only the speed changed.
        let voiceSettings: Record<string, unknown> | undefined;
        if (p.speed !== undefined) {
          const vs = await (deps.fetchImpl ?? fetch)(`https://api.elevenlabs.io/v1/voices/${p.voice.voiceId}/settings`, { headers: { "xi-api-key": key, Accept: "application/json" } });
          if (!vs.ok) return out("upstream-failed", { failedStatus: vs.status });
          voiceSettings = { ...((await vs.json()) as Record<string, unknown>), speed: p.speed };
        }
        res = await (deps.fetchImpl ?? fetch)(`https://api.elevenlabs.io/v1/text-to-speech/${p.voice.voiceId}?output_format=${NARRATION_OUTPUT_FORMAT}`, {
          method: "POST",
          headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
          body: JSON.stringify({ text: p.text, model_id: NARRATION_TTS_MODEL_ID, ...(voiceSettings ? { voice_settings: voiceSettings } : {}) }),
        });
      } catch {
        return out("upstream-failed", { failedStatus: 0 });
      }
      if (!res.ok) return out("upstream-failed", { failedStatus: res.status });
      let bytes: Buffer;
      try {
        bytes = Buffer.from(await res.arrayBuffer());
        await (deps.putImpl ?? put)(p.path, bytes, { access: "public", contentType: "audio/mpeg", allowOverwrite: true, addRandomSuffix: false, token });
      } catch {
        return out("store-failed");
      }
      clips[i] = { ...clips[i], status: "recorded", audioBase64: bytes.toString("base64") };
      recorded += 1;
    }
    return out("recorded");
  } finally {
    await (deps.delImpl ?? del)(PREPARE_LOCK, { token }).catch(() => {});
  }
}
