// ---------------------------------------------------------------------------------------------------------------------
// Owner-only speech recognition comparison (Dec 7, 2026; David: «Try better speech recognition», compare before switching).
//
// ADULTS AND SYNTHETIC CLIPS ONLY. The route behind this is open to the owner session or the release key, never to a child
// credential; no child audio exists and none may be sent here. Nothing in the children's recognizer changes: Nokt's microphone
// still uses `family-learning-nokt-stt.ts` alone.
//
// Same provider and model as today (OpenAI `gpt-transcribe`); ElevenLabs is not used for recognition (its terms exclude voice
// data of anyone under 18, so it is not a candidate for the children's microphone). One clip goes, one request after the other
// (so each latency is that request's own), as
//   (a) `today`          — exactly what Nokt's microphone sends: model + the German hint,
//   (b) `scene-language` — the same request with the language of the scene's character as the ONLY hint
//                          (es for Rosa / Dr. Mateo, en for June, de for Herr Baumann).
// The «no hint words» decision stands in both: no `prompt`, no keywords, nothing from a task or its answer key.
// Audio and transcripts are transient: returned to the caller, never stored, never logged.
// Server-only: reads `process.env`.
// ---------------------------------------------------------------------------------------------------------------------

import { buildNoktSttForm, NOKT_STT_MODEL, NOKT_STT_TIMEOUT_MS, OPENAI_TRANSCRIPTIONS_URL } from "./family-learning-nokt-stt.ts";

export const SCENE_LANGUAGES = ["de", "es", "en"] as const;
export type SceneLanguage = (typeof SCENE_LANGUAGES)[number];
export const isSceneLanguage = (v: unknown): v is SceneLanguage => typeof v === "string" && (SCENE_LANGUAGES as readonly string[]).includes(v);

export const STT_COMPARE_SYSTEMS = ["today", "scene-language"] as const;
export type SttSystem = (typeof STT_COMPARE_SYSTEMS)[number];
export type SttOutcome = { system: SttSystem; model: string; hint: SceneLanguage; ok: boolean; status: number; ms: number; transcript: string };
export const STT_COMPARE_MAX_CLIPS = 8;

/** (b): model, audio and ONE language hint — the same three fields as today's request, only the hint's value differs. */
export function buildSceneLanguageForm(file: File, language: SceneLanguage): FormData {
  const form = new FormData();
  form.append("model", NOKT_STT_MODEL);
  form.append("file", file);
  form.append("languages[]", language);
  return form;
}

async function timed(system: SttSystem, hint: SceneLanguage, call: () => Promise<Response>, now: () => number): Promise<SttOutcome> {
  const started = now();
  try {
    const res = await call();
    // Status only on failure: an upstream error body may quote the request.
    const data: { text?: unknown } = res.ok ? await res.json() : {};
    return { system, model: NOKT_STT_MODEL, hint, ok: res.ok, status: res.status, ms: Math.round(now() - started), transcript: typeof data.text === "string" ? data.text.trim() : "" };
  } catch {
    return { system, model: NOKT_STT_MODEL, hint, ok: false, status: 0, ms: Math.round(now() - started), transcript: "" };
  }
}

export type SttCompareDeps = { env?: Record<string, string | undefined>; fetchImpl?: typeof fetch; now?: () => number };
export const sttCompareConfigured = (env: Record<string, string | undefined> = process.env) => !!env.OPENAI_API_KEY;

/** One clip through both set-ups, sequentially. Without the key both answer `status: 503`; nothing is thrown. */
export async function compareStt(file: File, language: SceneLanguage, deps: SttCompareDeps = {}): Promise<SttOutcome[]> {
  const env = deps.env ?? process.env;
  const doFetch = deps.fetchImpl ?? fetch;
  const now = deps.now ?? (() => performance.now());
  const key = env.OPENAI_API_KEY;
  if (!key) return [{ system: "today", model: NOKT_STT_MODEL, hint: "de", ok: false, status: 503, ms: 0, transcript: "" }, { system: "scene-language", model: NOKT_STT_MODEL, hint: language, ok: false, status: 503, ms: 0, transcript: "" }];
  const post = (body: FormData) => () => doFetch(OPENAI_TRANSCRIPTIONS_URL, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body, signal: AbortSignal.timeout(NOKT_STT_TIMEOUT_MS) });
  const today = await timed("today", "de", post(buildNoktSttForm(file)), now);
  const scene = await timed("scene-language", language, post(buildSceneLanguageForm(file, language)), now);
  return [today, scene];
}
