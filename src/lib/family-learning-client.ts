// ---------------------------------------------------------------------------
// Browser transport for the learning cockpit.
//
// Mirrors `family-assistant-client.ts`: mint a short-lived child credential
// from the app, cache it until close to expiry, send every learning call with
// it, and drop everything on `reset()` (child switch). Every mutation carries
// an idempotency key and the revision the client last rendered, so a double
// tap, a retried request or a stale tab is settled by the server, never by
// this file. Isomorphic and dependency-free so `node --test` covers it.
// ---------------------------------------------------------------------------

import { readBridgeOrigin, type ChildId } from "./family-assistant-turn.ts";
import type { ChildView, LearningOp } from "./family-learning-state.ts";
import { isChildView } from "./family-learning-view-guard.ts";

export const LEARNING_SESSION_PATH = "/api/family/learning/session";
export const LEARNING_MISSION_PATH = "/api/family/learning/mission";
export const LEARNING_TELEMETRY_PATH = "/api/family/learning/telemetry";
export const LEARNING_NOKT_TRANSCRIBE_PATH = "/api/family/learning/nokt/transcribe";
export const LEARNING_NOKT_DISPATCH_PATH = "/api/family/learning/nokt/turn/dispatch";
export const LEARNING_NOKT_REPLY_PATH = "/api/family/learning/nokt/turn/reply";
/** The family runtime's Nokt route (bridge origin + this path), reached by the BROWSER — the hosted app cannot reach it. */
export const BRIDGE_NOKT_PATH = "/v1/nokt/turn";
/** Step 1 (S1-07, candidate): the app route that hands out the short-lived bridge credential for the unmute call. */
export const LEARNING_DEVICE_AUDIO_PATH = "/api/family/learning/device-audio";
/** Step 1 (S1-07): the bridge route that unmutes the Mac mini at its fixed volume (body `{ reason }` only). */
export const BRIDGE_DEVICE_AUDIO_PATH = "/v1/device/audio";
/** Step 1 (S1-07): at most one unmute request per reason within this window (the bridge rate-limits too). */
export const DEVICE_AUDIO_MIN_INTERVAL_MS = 60_000;
/**
 * The closed set of device-audio reasons the bridge knows. Visits and Nokt unmute at the learning volume (70); a Game
 * Studio game start (every game started through the Studio play flow, chess included — Nov 18, 2026) at the lower
 * Studio volume (40). The bridge maps the reason to its fixed volume; a request never carries a volume.
 */
export const DEVICE_AUDIO_REASONS = Object.freeze(["visit-start", "nokt-open", "studio-start"] as const);
export type DeviceAudioReason = (typeof DEVICE_AUDIO_REASONS)[number];
export function isDeviceAudioReason(value: unknown): value is DeviceAudioReason {
  return typeof value === "string" && (DEVICE_AUDIO_REASONS as readonly string[]).includes(value);
}

/** One Nokt turn as the panel sends it; the server builds everything else (context, request, binding). */
export type NoktTurnInput =
  | { step: string; part: string; purpose: "diagnostic" | "reflection"; entry: "manual" | "offer" | "planned"; sessionId: string; turnId: string; text?: string; via?: "voice" | "typed"; opener?: boolean }
  /** Content v7: a conversation outside the task talk; the page is the server's. No `text` = an opener (welcome, first debrief question, reaction to the saved sentence). */
  | { purpose: "home" | "welcome" | "visit" | "writing" | "debrief" | "character"; sessionId: string; turnId: string; text?: string; via?: "voice" | "typed"; choice?: string };

/** The runtime's refusal as the browser saw it, in the closed vocabulary the reply route accepts (it only names a reason). */
export function noReplyCodeOf(status: number, code: unknown): "attempts_exhausted" | "usage_limit" | "busy" | "bad_request" | "unavailable" | "timeout" {
  if (status === 429) return code === "attempts_exhausted" ? "attempts_exhausted" : code === "busy" ? "busy" : "usage_limit";
  if (status === 400 || status === 409 || status === 422) return "bad_request";
  if (status === 504) return "timeout";
  return "unavailable";
}
export const LEARNING_REFRESH_MARGIN_MS = 60_000;

export type LearningSessionInfo = { child: ChildId; token: string; expiresAt: number };

/**
 * "unprepared" is the server's explicit answer that no mission exists for this
 * child (`{ view: null, prepared: false }`); "bad-response" is a malformed or
 * mismatched payload and is never evidence of absence.
 */
/** R5-1: the identity the request was rendered against (erasure generation + running visit instance); the server refuses a mismatch as stale. */
export type MutationContext = { erasureGeneration: number; visit: { id: string; startedAt: string } | null };

export type LearningFailure = "no-session" | "network" | "bad-response" | "unauthorized" | "unavailable" | "unprepared";
// Every adopted view — read or write response, applied/replayed/stale/refused —
// must satisfy the full runtime ChildView contract (family-learning-view-guard);
// a record that merely names the right child is rejected as bad-response.

export type LearningReadOutcome = { ok: true; view: ChildView } | { ok: false; failure: LearningFailure; status?: number };

export type LearningMutateOutcome =
  | { ok: true; status: "applied" | "replayed"; view: ChildView; result: Record<string, unknown> }
  | { ok: true; status: "stale"; view: ChildView }
  | { ok: false; status: "refused"; code: string; message: string; view: ChildView }
  | { ok: false; failure: LearningFailure; status?: number };

/** One Nokt push-to-talk turn: the transcript the child then sees and may correct, or why there is none. */
export type NoktTranscribeOutcome = { ok: true; transcript: string } | { ok: false; failure: LearningFailure | "cancelled" | "empty"; status?: number };

/** How often a Nokt reply is re-posted when other taps moved the revision meanwhile. */
export const NOKT_REPLY_STALE_RETRIES = 5;

/** Dec 12 (Visit 14 F7-MATEO): how often his answer is re-posted when a live character turn moved the revision meanwhile. */
export const MUTATE_STALE_RETRIES = 4;

/**
 * Dec 12: an answer to the open step must never be lost to a write that happened in the same moment (the character's live talk
 * writes to the same record). Re-post only while the newer view still has THAT step open — anything else (the step finished,
 * another step, no visit) is a real change the child must see first.
 */
export function stepStillOpen(action: { a: string; step?: unknown }): ((view: ChildView) => boolean) | undefined {
  if (!["produce", "practice", "answer-part", "answer-question", "reason"].includes(action.a) || typeof action.step !== "string") return undefined;
  const step = action.step;
  return (view) => {
    const active = view.mission?.active ?? null;
    return !!active && active.id === step && active.status === "active";
  };
}

export type LearningClientDeps = {
  fetchImpl?: typeof fetch;
  now?: () => number;
  newIdempotencyKey?: () => string;
};

export type LearningClient = {
  /** `timeZone` (IANA, from the browser) scopes the progress strip's Monday–Sunday week; the server validates it. */
  read: (childId: ChildId, options?: { signal?: AbortSignal; timeZone?: string | null }) => Promise<LearningReadOutcome>;
  /**
   * `retryStale` (Dec 12): when the server answers stale (another write — e.g. a character's live reply — moved the revision in
   * the same moment) and the newer view still accepts the op, the SAME op is re-posted on the newer revision with the SAME
   * idempotency key (a stale answer stores nothing; a lost acknowledgement replays). Bounded by `MUTATE_STALE_RETRIES`.
   */
  mutate: (childId: ChildId, op: LearningOp, expectedRevision: number, options?: { signal?: AbortSignal; idempotencyKey?: string; context?: MutationContext; timeZone?: string | null; retryStale?: (view: ChildView) => boolean }) => Promise<LearningMutateOutcome>;
  /** Send one bounded telemetry batch (idempotent by batch id); failures are silent by design. */
  sendTelemetry: (childId: ChildId, batch: { batchId: string; visitId: string; visitStartedAt: string; erasureGeneration: number; events: unknown[] }, options?: { signal?: AbortSignal; keepalive?: boolean }) => Promise<boolean>;
  /** One Nokt turn (dispatch → backend → verified reply); the outcome carries the adopted view like `mutate`. Aborting cancels it. */
  noktTurn: (childId: ChildId, turn: NoktTurnInput, expectedRevision: number, options: { signal: AbortSignal; context: MutationContext; timeZone?: string | null }) => Promise<LearningMutateOutcome | { ok: false; failure: "cancelled" }>;
  /**
   * Step 1 (S1-07): ask the Mac mini to be audible (visit start, Nokt opens). Off unless the server enables it; failures are
   * silent and never block the visit. Returns what happened, for telemetry only.
   */
  deviceAudio: (childId: ChildId, reason: DeviceAudioReason) => Promise<"sent" | "off" | "throttled" | "failed">;
  /** Upload one recorded turn for Nokt; aborting `signal` cancels the upload and the server's provider call. */
  /** `language`: the scene character's language (Dec 7 2026), sent only when it is not German; the server's default stays German. */
  transcribeNokt: (childId: ChildId, audio: Blob, fileName: string, options: { signal: AbortSignal; language?: "de" | "es" | "en" }) => Promise<NoktTranscribeOutcome>;
  reset: () => void;
  peekSession: () => LearningSessionInfo | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The browser's IANA zone, or null when unavailable (the server then uses the household default). */
export function browserTimeZone(): string | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof tz === "string" && tz.length > 0 && tz.length <= 64 ? tz : null;
  } catch {
    return null;
  }
}

export function readLearningSession(value: unknown): LearningSessionInfo | null {
  if (!isRecord(value)) return null;
  const { child, token, expiresAt } = value;
  if (child !== "santiago" && child !== "isabel") return null;
  if (typeof token !== "string" || !token) return null;
  if (typeof expiresAt !== "number" || !Number.isFinite(expiresAt)) return null;
  return { child, token, expiresAt };
}

export function createLearningClient(deps: LearningClientDeps = {}): LearningClient {
  const doFetch = deps.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const now = deps.now ?? (() => Date.now());
  const newKey =
    deps.newIdempotencyKey ??
    (() => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `k-${now()}-${Math.random().toString(36).slice(2, 10)}`));

  let cached: LearningSessionInfo | null = null;
  const lastAudio = new Map<string, number>();

  async function session(childId: ChildId, signal: AbortSignal | undefined): Promise<LearningSessionInfo | null> {
    if (cached && cached.child === childId && cached.expiresAt - now() > LEARNING_REFRESH_MARGIN_MS) return cached;
    cached = null;
    let response: Response;
    try {
      response = await doFetch(LEARNING_SESSION_PATH, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ childId }),
        signal,
      });
    } catch {
      return null;
    }
    if (!response.ok) return null;
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return null;
    }
    const info = readLearningSession(payload);
    if (!info || info.child !== childId) return null;
    cached = info;
    return info;
  }

  function failureFor(status: number): LearningFailure {
    if (status === 401 || status === 403) return "unauthorized";
    if (status === 503) return "unavailable";
    return "bad-response";
  }

  /** The one reading of a mutation response (mission PUT and the Nokt turn): applied/replayed/stale/refused, or a failure. */
  async function readMutation(response: Response, childId: ChildId): Promise<LearningMutateOutcome> {
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return { ok: false, failure: failureFor(response.status), status: response.status };
    }
    if (!isRecord(payload) || !isChildView(payload.view, childId)) {
      if (response.status === 401) cached = null;
      return { ok: false, failure: failureFor(response.status), status: response.status };
    }
    const view: ChildView = payload.view;
    if (response.status === 200 && (payload.status === "applied" || payload.status === "replayed")) {
      return { ok: true, status: payload.status, view, result: isRecord(payload.result) ? payload.result : {} };
    }
    if (response.status === 409) return { ok: true, status: "stale", view };
    if (response.status === 422 && typeof payload.code === "string") {
      return { ok: false, status: "refused", code: payload.code, message: typeof payload.message === "string" ? payload.message : "", view };
    }
    return { ok: false, failure: failureFor(response.status), status: response.status };
  }

  return {
    async read(childId, options) {
      const info = await session(childId, options?.signal);
      if (!info) return { ok: false, failure: "no-session" };
      let response: Response;
      const tz = options?.timeZone ?? null;
      try {
        response = await doFetch(tz ? `${LEARNING_MISSION_PATH}?tz=${encodeURIComponent(tz)}` : LEARNING_MISSION_PATH, { headers: { Authorization: `Bearer ${info.token}` }, signal: options?.signal });
      } catch {
        return { ok: false, failure: "network" };
      }
      if (!response.ok) {
        if (response.status === 401) cached = null;
        return { ok: false, failure: failureFor(response.status), status: response.status };
      }
      try {
        const payload: unknown = await response.json();
        if (!isRecord(payload)) return { ok: false, failure: "bad-response", status: response.status };
        if (payload.prepared === false && payload.view === null && payload.child === childId) return { ok: false, failure: "unprepared", status: response.status };
        if (!isChildView(payload.view, childId)) return { ok: false, failure: "bad-response", status: response.status };
        return { ok: true, view: payload.view };
      } catch {
        return { ok: false, failure: "bad-response", status: response.status };
      }
    },

    async mutate(childId, op, expectedRevision, options) {
      const info = await session(childId, options?.signal);
      if (!info) return { ok: false, failure: "no-session" };
      const idempotencyKey = options?.idempotencyKey ?? newKey();
      let revision = expectedRevision;
      for (let attempt = 0; ; attempt += 1) {
        let response: Response;
        try {
          response = await doFetch(LEARNING_MISSION_PATH, {
            method: "PUT",
            headers: { Authorization: `Bearer ${info.token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ op, expectedRevision: revision, idempotencyKey, context: options?.context ?? null, ...(options?.timeZone ? { tz: options.timeZone } : {}) }),
            signal: options?.signal,
          });
        } catch {
          return { ok: false, failure: "network" };
        }
        const out = await readMutation(response, childId);
        // Dec 12: stale only because something else wrote in the same moment, and his step is still open → the same op again.
        if (!(out.ok && out.status === "stale") || !options?.retryStale || attempt >= MUTATE_STALE_RETRIES || options.signal?.aborted || out.view.revision <= revision || !options.retryStale(out.view)) return out;
        revision = out.view.revision;
      }
    },

    async noktTurn(childId, turn, expectedRevision, options) {
      // 1. Dispatch: the server records his line and returns the request it built (never the answer key) + a `learn` token.
      const info = await session(childId, options.signal);
      if (options.signal.aborted) return { ok: false, failure: "cancelled" };
      if (!info) return { ok: false, failure: "no-session" };
      const post = async (path: string, body: Record<string, unknown>, revision: number): Promise<LearningMutateOutcome | { ok: false; failure: "cancelled" }> => {
        let response: Response;
        try {
          response = await doFetch(path, { method: "POST", headers: { Authorization: `Bearer ${info.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ ...body, expectedRevision: revision, context: options.context, ...(options.timeZone ? { tz: options.timeZone } : {}) }), signal: options.signal, cache: "no-store" });
        } catch {
          return { ok: false, failure: options.signal.aborted ? "cancelled" : "network" };
        }
        return readMutation(response, childId);
      };
      // Nov 8: any tap in the same moment moves the revision. A turn is never lost to that: a stale answer is re-posted on the
      // newest revision (dispatch and reply are both idempotent by turn id).
      const fresh = async (path: string, body: Record<string, unknown>, revision: number) => {
        let current = revision;
        for (let attempt = 0; ; attempt += 1) {
          const posted = await post(path, body, current);
          if (!(posted.ok && posted.status === "stale") || attempt >= NOKT_REPLY_STALE_RETRIES) return posted;
          current = posted.view.revision;
        }
      };
      const dispatched = await fresh(LEARNING_NOKT_DISPATCH_PATH, { ...turn }, expectedRevision);
      if (!dispatched.ok || dispatched.status !== "applied") return dispatched;
      const r = dispatched.result as { turnId?: unknown; request?: unknown; bridge?: { url?: unknown; token?: unknown } };
      const origin = readBridgeOrigin(r.bridge?.url);
      // 2. The browser (on the Mac mini) asks the family runtime; bearer only, no cookies, nothing else is sent.
      let reply: string | null = null;
      let receipt: string | null = null;
      let noReply: ReturnType<typeof noReplyCodeOf> | "unreachable" | null = null;
      if (origin && typeof r.bridge?.token === "string" && r.request && r.turnId === turn.turnId) {
        // Visit 13 review (Dec 10): a story character gets ONE retry when the runtime is briefly unavailable (5xx, network),
        // so a passing hiccup doesn't end the scene. Same turn id; a refusal (429, 4xx) is never retried.
        const tries = !("step" in turn) && turn.purpose === "character" ? 2 : 1;
        for (let attempt = 1; attempt <= tries; attempt += 1) {
          noReply = null;
          let again = false;
          try {
            const res = await doFetch(`${origin}${BRIDGE_NOKT_PATH}`, { method: "POST", headers: { Authorization: `Bearer ${r.bridge.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ turnId: turn.turnId, request: r.request }), signal: options.signal, cache: "no-store", credentials: "omit", mode: "cors" });
            if (res.ok) {
              const body = (await res.json()) as { reply?: unknown; receipt?: unknown };
              if (typeof body.reply === "string") reply = body.reply;
              if (typeof body.receipt === "string") receipt = body.receipt;
            } else if (res.status === 429 || !("step" in turn)) {
              // The runtime refused. The task talk (Visit 7 contract) passes on only the used-up day; the content-v7 purposes say
              // why honestly (busy, provider limit, a request it does not accept …) — a reason for the parent, never authority.
              const body = (await res.json().catch(() => null)) as { code?: unknown } | null;
              const code = noReplyCodeOf(res.status, body?.code);
              if (code === "attempts_exhausted" || !("step" in turn)) noReply = code;
              again = res.status >= 500;
            }
          } catch {
            if (options.signal.aborted) return { ok: false, failure: "cancelled" };
            if (!("step" in turn)) noReply = "unreachable";
            again = true;
          }
          if (!again || attempt === tries || options.signal.aborted) break;
          await new Promise((done) => setTimeout(done, 1500));
        }
      } else if (!("step" in turn)) noReply = "unreachable";
      // Cancelled (closed, navigated, task changed) after dispatch: nothing more is sent; his line stays without a reply.
      if (options.signal.aborted) return { ok: false, failure: "cancelled" };
      // 3. The reply EXACTLY as received (or none); the server checks the receipt and the engine binds and guards it.
      // The child may tap something while the runtime answers (a closing answer, a next step): that must never cost the reply.
      const replyBody = { ...("step" in turn ? { step: turn.step } : { purpose: turn.purpose }), turnId: turn.turnId, reply: reply ?? null, receipt: reply === null ? null : receipt, ...(reply === null && noReply ? { noReply } : {}) };
      return fresh(LEARNING_NOKT_REPLY_PATH, replyBody, dispatched.view.revision);
    },

    async sendTelemetry(childId, batch, options) {
      const info = await session(childId, options?.signal);
      if (!info) return false;
      try {
        const response = await doFetch(LEARNING_TELEMETRY_PATH, { method: "POST", headers: { Authorization: `Bearer ${info.token}`, "Content-Type": "application/json" }, body: JSON.stringify(batch), signal: options?.signal, keepalive: options?.keepalive });
        return response.ok;
      } catch {
        return false;
      }
    },

    async deviceAudio(childId, reason) {
      if (!isDeviceAudioReason(reason)) return "failed";
      const key = `${childId}:${reason}`;
      const last = lastAudio.get(key);
      if (last !== undefined && now() - last < DEVICE_AUDIO_MIN_INTERVAL_MS) return "throttled";
      lastAudio.set(key, now());
      const info = await session(childId, undefined);
      if (!info) return "failed";
      try {
        const res = await doFetch(LEARNING_DEVICE_AUDIO_PATH, { method: "POST", headers: { Authorization: `Bearer ${info.token}` }, cache: "no-store" });
        if (!res.ok) return "failed";
        const body = (await res.json()) as { enabled?: unknown; bridge?: { url?: unknown; token?: unknown } };
        if (body.enabled !== true) return "off";
        const origin = readBridgeOrigin(body.bridge?.url);
        if (!origin || typeof body.bridge?.token !== "string") return "failed";
        const out = await doFetch(`${origin}${BRIDGE_DEVICE_AUDIO_PATH}`, { method: "POST", headers: { Authorization: `Bearer ${body.bridge.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ reason }), cache: "no-store", credentials: "omit", mode: "cors" });
        return out.ok ? "sent" : "failed";
      } catch {
        return "failed";
      }
    },

    async transcribeNokt(childId, audio, fileName, options) {
      const info = await session(childId, options.signal);
      if (options.signal.aborted) return { ok: false, failure: "cancelled" };
      if (!info) return { ok: false, failure: "no-session" };
      const form = new FormData();
      form.append("audio", audio, fileName);
      if (options.language && options.language !== "de") form.append("language", options.language);
      let response: Response;
      try {
        response = await doFetch(LEARNING_NOKT_TRANSCRIBE_PATH, { method: "POST", headers: { Authorization: `Bearer ${info.token}` }, body: form, signal: options.signal, cache: "no-store" });
      } catch {
        return { ok: false, failure: options.signal.aborted ? "cancelled" : "network" };
      }
      if (!response.ok) {
        if (response.status === 401) cached = null;
        return { ok: false, failure: failureFor(response.status), status: response.status };
      }
      try {
        const payload: unknown = await response.json();
        if (!isRecord(payload) || typeof payload.transcript !== "string") return { ok: false, failure: "bad-response", status: response.status };
        const transcript = payload.transcript.trim();
        return transcript ? { ok: true, transcript } : { ok: false, failure: "empty" };
      } catch {
        return { ok: false, failure: options.signal.aborted ? "cancelled" : "bad-response", status: response.status };
      }
    },

    reset() {
      cached = null;
    },

    peekSession() {
      return cached;
    },
  };
}
