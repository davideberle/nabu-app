import { NextResponse } from "next/server";
import { NO_STORE, refuse, requireOwnerOrReleaseKey } from "@/lib/family-learning-auth";
import { servedNarrationCatalog } from "@/lib/family-narration-catalog-server";
import { readNarrationClip, resolveLineVoice } from "@/lib/family-narration-store";
import { AUDITION_SET_IDS, AUDITION_SET_TITLES, auditionSetStatus, isAuditionSetId, readAuditionClip } from "@/lib/family-narration-audition";

/**
 * GET /api/family/learning/parent/narration/audition — owner session or release key ONLY, read-only, free (Dec 7, 2026).
 * Without `voice`/`line`: the fixed audition sets (title, voice label, line, text, recorded or not) for the owner page.
 * With `set`, `voice`, `line`: that one stored clip as audio/mpeg. Only clips of the compiled sets can be named; no provider
 * call, no ledger entry, nothing written. No child route reads these clips.
 * With `catalog=<line id>` (Dec 7, evening): the clip a visit would play for that catalogued line, read through the same store
 * function as the child clip route, with `X-Voice-Key` (first 12 hex of the hash of the resolved voice, never the voice id) and
 * the line's slot — for the owner's spot check after a voice change. Fixed reviewed scripts only; no child record.
 */
export async function GET(request: Request) {
  const access = await requireOwnerOrReleaseKey(request, "audition-clips");
  if (!access.ok) return access.response;
  const q = new URL(request.url).searchParams;
  const catalogId = q.get("catalog");
  if (catalogId !== null) {
    const l = servedNarrationCatalog().find((x) => x.id === catalogId);
    const voice = l ? resolveLineVoice(l) : null;
    const stream = l && voice ? await readNarrationClip(l) : null;
    if (!l || !voice || !stream) return refuse(404, "Not found");
    return new Response(stream, { headers: { ...NO_STORE, "Content-Type": "audio/mpeg", "X-Voice-Key": voice.key, "X-Voice-Era": voice.era, "X-Slot": String(l.slot ?? "") } });
  }
  const set = q.get("set");
  if (set === null) {
    const sets = await Promise.all(AUDITION_SET_IDS.map(async (id) => ({ id, title: AUDITION_SET_TITLES[id], clips: await auditionSetStatus(id) })));
    return NextResponse.json({ sets }, { headers: NO_STORE });
  }
  const line = Number(q.get("line"));
  const voice = q.get("voice") ?? "";
  if (!isAuditionSetId(set) || !Number.isInteger(line)) return refuse(404, "Not found");
  const bytes = await readAuditionClip(set, voice, line);
  if (!bytes) return refuse(404, "Not found");
  return new Response(new Uint8Array(bytes), { headers: { ...NO_STORE, "Content-Type": "audio/mpeg", "Content-Length": String(bytes.length) } });
}
