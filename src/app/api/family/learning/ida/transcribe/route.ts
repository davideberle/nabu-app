import { refuse, NO_STORE } from "@/lib/family-learning-auth";
import { adultIdaScope } from "@/lib/family-learning-ida-scope";
import { noktSttFailure, noktSttModeFromEnv, noktTranscriberFor, NoktSttUpstreamError } from "@/lib/family-learning-nokt-stt";
import { AUDIO_UPLOAD_ISSUE_MESSAGES, checkAudioUpload, createTranscriptionAdmission } from "@/lib/family-transcription";

const admitAdultTranscription = createTranscriptionAdmission();

export async function POST(request: Request) {
  const guard = await adultIdaScope(request);
  if (guard.error) return guard.error;

  const transcriber = noktTranscriberFor(noktSttModeFromEnv(process.env));
  if (!transcriber) return refuse(503, "Ida cannot listen right now");

  if (!admitAdultTranscription("ida:adult", Date.now())) {
    return Response.json({ error: "Too many transcription requests" }, { status: 429, headers: { ...NO_STORE, "Retry-After": "30" } });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return refuse(400, "Expected multipart/form-data");
  }
  const upload = checkAudioUpload(formData.get("audio"));
  if (!upload.ok) return refuse(400, AUDIO_UPLOAD_ISSUE_MESSAGES[upload.issue]);

  try {
    const result = await transcriber.transcribe(upload.file, request.signal);
    return Response.json(result, { headers: NO_STORE });
  } catch (error) {
    if (request.signal.aborted) return refuse(499, "Cancelled");
    // Operator detail is the upstream status or the error class only — never the recording or a transcript.
    console.error("[family/learning/ida/transcribe] transcription failed", error instanceof NoktSttUpstreamError ? error.status : error instanceof Error ? error.name : "unknown");
    const failure = noktSttFailure(error);
    return refuse(failure.status, failure.error);
  }
}
