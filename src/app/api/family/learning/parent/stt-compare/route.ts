import { NextResponse } from "next/server";
import { NO_STORE, refuse, requireOwnerOrReleaseKey } from "@/lib/family-learning-auth";
import { compareStt, isSceneLanguage, sttCompareConfigured, STT_COMPARE_MAX_CLIPS } from "@/lib/family-stt-compare";
import { AUDIO_UPLOAD_ISSUE_MESSAGES, checkAudioUpload } from "@/lib/family-transcription";

/**
 * POST /api/family/learning/parent/stt-compare — owner session or release key ONLY (Dec 7, 2026).
 * multipart/form-data with `language` (de | es | en: the language of the scene) and 1–8 `audio` files → for each file the
 * transcript of today's request (OpenAI gpt-transcribe with the German hint, as Nokt's microphone sends it) and of the same
 * request with `language` as the only hint, with each request's latency. No prompt, no keywords in either.
 *
 * For an ADULT's own voice and synthetic test clips. No child route, no child credential, no child record is involved, and the
 * children's recognizer is not changed by anything here. Audio and transcripts are returned to the caller only: never stored,
 * never logged (the log line carries counts and statuses).
 */
export const maxDuration = 120;

export async function POST(request: Request) {
  const access = await requireOwnerOrReleaseKey(request, "stt-comparison");
  if (!access.ok) return access.response;
  if (!sttCompareConfigured()) return refuse(503, "No recognizer is configured");
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return refuse(400, "Expected multipart/form-data");
  }
  const language = formData.get("language");
  if (!isSceneLanguage(language)) return refuse(400, "language must be de, es or en");
  const candidates = formData.getAll("audio");
  if (candidates.length < 1 || candidates.length > STT_COMPARE_MAX_CLIPS) return refuse(400, `Expected 1 to ${STT_COMPARE_MAX_CLIPS} audio files`);
  const files: File[] = [];
  for (const candidate of candidates) {
    const upload = checkAudioUpload(candidate);
    if (!upload.ok) return refuse(400, AUDIO_UPLOAD_ISSUE_MESSAGES[upload.issue]);
    files.push(upload.file);
  }
  const clips = [];
  for (const file of files) clips.push({ results: await compareStt(file, language) });
  console.info(`[family/learning/parent/stt-compare] by ${access.via}: ${clips.length} clip(s), hint ${language}, statuses ${clips.map((c) => c.results.map((r) => r.status).join("/")).join(" ")}`);
  return NextResponse.json({ adultOnly: true, language, clips }, { headers: NO_STORE });
}
