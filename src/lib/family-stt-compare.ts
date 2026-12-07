// ---------------------------------------------------------------------------------------------------------------------
// Owner-only speech recognition comparison (Dec 7, 2026; David: «Try better speech recognition», compare before switching).
//
// ADULTS AND SYNTHETIC CLIPS ONLY. The route behind this is open to the owner session or the release key, never to a child
// credential; no child audio exists and none may be sent here. Nothing in the children's recognizer changes: Nokt's microphone
// still uses `family-learning-nokt-stt.ts` alone, with no prompt and no keyterms.
//
// One clip goes, one after the other (so each latency is that provider's own), to
//   (a) `today`        — OpenAI gpt-transcribe exactly as Nokt's microphone sends it (model + German hint, nothing else),
//   (b) `scribe`       — ElevenLabs Scribe v2 exactly as the household assistant sends it,
//   (c) `scribe-terms` — (b) plus the fixed scene vocabulary below as `keyterms`.
// Audio and transcripts are transient: returned to the caller, never stored, never logged.
// Server-only: reads `process.env`.
// ---------------------------------------------------------------------------------------------------------------------

import { buildNoktSttForm, NOKT_STT_MODEL, NOKT_STT_TIMEOUT_MS, OPENAI_TRANSCRIPTIONS_URL } from "./family-learning-nokt-stt.ts";
import { buildSttForm, STT_MODEL_ID } from "./family-transcription.ts";

const ELEVENLABS_STT_URL = "https://api.elevenlabs.io/v1/speech-to-text";

/**
 * The words of the Visit 12 scene (places, animals, things, people) — vocabulary, not answers to a task. Fixed here; nothing from
 * a request or from an answer key is ever added.
 */
export const SCENE_KEYTERMS: readonly string[] = Object.freeze(["Krebse", "Krebs", "Kiefer", "Qualle", "Quallen", "Plastiksack", "Seegras", "Schildkröte", "Flip", "Salat", "Schere", "Herr Baumann", "Rosa", "Dr. Mateo", "cangrejo", "bolsa", "bolsas", "bomba", "tortuga", "medusa"]);

export const STT_COMPARE_SYSTEMS = ["today", "scribe", "scribe-terms"] as const;
export type SttSystem = (typeof STT_COMPARE_SYSTEMS)[number];
export type SttOutcome = { system: SttSystem; model: string; ok: boolean; status: number; ms: number; transcript: string };
export const STT_COMPARE_MAX_CLIPS = 8;

export function buildScribeTermsForm(file: File): FormData {
  const form = buildSttForm(file);
  for (const term of SCENE_KEYTERMS) form.append("keyterms", term);
  return form;
}

async function timed(system: SttSystem, model: string, call: () => Promise<Response>, now: () => number): Promise<SttOutcome> {
  const started = now();
  try {
    const res = await call();
    // Status only on failure: an upstream error body may quote the request.
    const data: { text?: unknown } = res.ok ? await res.json() : {};
    return { system, model, ok: res.ok, status: res.status, ms: Math.round(now() - started), transcript: typeof data.text === "string" ? data.text.trim() : "" };
  } catch {
    return { system, model, ok: false, status: 0, ms: Math.round(now() - started), transcript: "" };
  }
}

export type SttCompareDeps = { env?: Record<string, string | undefined>; fetchImpl?: typeof fetch; now?: () => number };
export const sttCompareConfigured = (env: Record<string, string | undefined> = process.env) => ({ today: !!env.OPENAI_API_KEY, scribe: !!env.ELEVENLABS_API_KEY });

/** One clip through the three set-ups, sequentially. A missing key yields `status: 503` for that system; nothing is thrown. */
export async function compareStt(file: File, deps: SttCompareDeps = {}): Promise<SttOutcome[]> {
  const env = deps.env ?? process.env;
  const doFetch = deps.fetchImpl ?? fetch;
  const now = deps.now ?? (() => performance.now());
  const openai = env.OPENAI_API_KEY;
  const eleven = env.ELEVENLABS_API_KEY;
  const off = (system: SttSystem, model: string): SttOutcome => ({ system, model, ok: false, status: 503, ms: 0, transcript: "" });
  const timeout = () => AbortSignal.timeout(NOKT_STT_TIMEOUT_MS);
  const out: SttOutcome[] = [];
  out.push(openai ? await timed("today", NOKT_STT_MODEL, () => doFetch(OPENAI_TRANSCRIPTIONS_URL, { method: "POST", headers: { Authorization: `Bearer ${openai}` }, body: buildNoktSttForm(file), signal: timeout() }), now) : off("today", NOKT_STT_MODEL));
  out.push(eleven ? await timed("scribe", STT_MODEL_ID, () => doFetch(ELEVENLABS_STT_URL, { method: "POST", headers: { "xi-api-key": eleven }, body: buildSttForm(file), signal: timeout() }), now) : off("scribe", STT_MODEL_ID));
  out.push(eleven ? await timed("scribe-terms", STT_MODEL_ID, () => doFetch(ELEVENLABS_STT_URL, { method: "POST", headers: { "xi-api-key": eleven }, body: buildScribeTermsForm(file), signal: timeout() }), now) : off("scribe-terms", STT_MODEL_ID));
  return out;
}
