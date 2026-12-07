// ---------------------------------------------------------------------------------------------------------------------
// Owner-only, read-only look into the ElevenLabs voice library (Dec 7, 2026): candidates for Herr Baumann (`de-male`).
// FIXED filters compiled in — nothing from the request reaches the provider. Free GETs only: no recording, no voice added,
// no setting changed. Returns catalogue metadata (public voice ids, names, descriptions); never a key.
// Server-only: reads `process.env`; imported only by the owner narration route.
// ---------------------------------------------------------------------------------------------------------------------

import { NARRATION_KEY_ENV, NARRATION_TTS_MODEL_ID } from "./family-narration-store.ts";

const SHARED_VOICES_URL = "https://api.elevenlabs.io/v1/shared-voices";
/** German, male, most used first; three pages of 100. */
export const LIBRARY_QUERY = { language: "de", gender: "male", sort: "usage_character_count_1y", page_size: "100" } as const;
export const LIBRARY_PAGES = 3;

export type LibraryVoice = { voiceId: string; ownerId: string; name: string; age: string; accent: string; descriptive: string; useCase: string; category: string; description: string; rate: number | null; noticeDays: number | null; freeUsersAllowed: boolean; usage1y: number; clonedBy: number; verifiedDeV2: string[]; previewUrl: string | null };
export type LibraryListing = { status: "listed" | "not-configured" | "upstream-failed"; failedStatus?: number; pages: number; total: number; voices: LibraryVoice[] };

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Keeps only voices the provider lists as verified for German on the app's recording model; `verifiedDeV2` holds the accents. */
export function toLibraryVoice(v: Raw): LibraryVoice | null {
  const verified = Array.isArray(v.verified_languages) ? (v.verified_languages as Raw[]) : [];
  const de = verified.filter((x) => x && x.language === "de" && x.model_id === NARRATION_TTS_MODEL_ID).map((x) => str(x.accent) || "?");
  if (!de.length || !str(v.voice_id) || !str(v.public_owner_id)) return null;
  return { voiceId: str(v.voice_id), ownerId: str(v.public_owner_id), name: str(v.name), age: str(v.age), accent: str(v.accent), descriptive: str(v.descriptive), useCase: str(v.use_case), category: str(v.category), description: str(v.description).slice(0, 600), rate: num(v.rate), noticeDays: num(v.notice_period), freeUsersAllowed: v.free_users_allowed === true, usage1y: num(v.usage_character_count_1y) ?? 0, clonedBy: num(v.cloned_by_count) ?? 0, verifiedDeV2: [...new Set(de)], previewUrl: str(v.preview_url) || null };
}

export async function listLibraryVoices(deps: { env?: Record<string, string | undefined>; fetchImpl?: typeof fetch } = {}): Promise<LibraryListing> {
  const env = deps.env ?? process.env;
  const doFetch = deps.fetchImpl ?? fetch;
  const keys = [env[NARRATION_KEY_ENV], env.ELEVENLABS_API_KEY].filter((k): k is string => !!k);
  if (!keys.length) return { status: "not-configured", pages: 0, total: 0, voices: [] };
  const voices: LibraryVoice[] = [];
  let total = 0;
  let pages = 0;
  let key = keys[0];
  for (let page = 0; page < LIBRARY_PAGES; page += 1) {
    const url = `${SHARED_VOICES_URL}?${new URLSearchParams({ ...LIBRARY_QUERY, page: String(page) })}`;
    let res: Response;
    try {
      res = await doFetch(url, { headers: { "xi-api-key": key, Accept: "application/json" } });
      // The recording-only key may not read the library: fall back to the household key once.
      if ((res.status === 401 || res.status === 403) && page === 0 && keys[1] && key !== keys[1]) {
        key = keys[1];
        res = await doFetch(url, { headers: { "xi-api-key": key, Accept: "application/json" } });
      }
    } catch {
      return { status: "upstream-failed", failedStatus: 0, pages, total, voices };
    }
    if (!res.ok) return { status: "upstream-failed", failedStatus: res.status, pages, total, voices };
    const data = (await res.json()) as { voices?: Raw[]; has_more?: boolean; total_count?: number };
    pages += 1;
    total += data.voices?.length ?? 0;
    for (const v of data.voices ?? []) {
      const lv = toLibraryVoice(v);
      if (lv) voices.push(lv);
    }
    if (!data.has_more) break;
  }
  return { status: "listed", pages, total, voices };
}
