// ---------------------------------------------------------------------------
// Browser client for the approved-game library and paid play.
//
// Two servers, two credentials, no shared authority:
//   - Family routes on this origin (`/api/family/games/*`, `/api/family/play/*`)
//     with the child games bearer — allowance, purchase, lease.
//   - The Game Studio child adapter on the tailnet (`studio.url`) with the
//     Studio credential — library, content, edit, and the play meter ticks.
//
// Pure fetch plumbing; no React. Testable through `fetchImpl`.
// ---------------------------------------------------------------------------

import type { ChildId } from "./family-assistant-turn.ts";
import type { PlayLease, PlayPhase } from "./family-play.ts";
import type { DailyPlayView, PurchasePurpose } from "./family-daily-play.ts";

export const GAMES_SESSION_PATH = "/api/family/games/session";
export const PLAY_STATE_PATH = "/api/family/play/state";
export const PLAY_PURCHASES_PATH = "/api/family/play/purchases";
export const PLAY_CHESS_PURCHASES_PATH = "/api/family/play/chess-purchases";
export const PLAY_LEASES_PATH = "/api/family/play/leases";
export const SESSION_REFRESH_MARGIN_MS = 60_000;

export type StudioAccess = { url: string; token: string; expiresAt: number };
export type GamesSession = { child: ChildId; token: string; expiresAt: number; studio: StudioAccess | null };

/** The purchased chess allowance (November 1, 2026: 1 coin / 15 minutes, no activity requirement). */
export type ChessStateView = {
  gameId: string;
  grantedSeconds: number;
  consumedSeconds: number;
  remainingSeconds: number;
  price: { coins: number; seconds: number };
};

export type PlayStateView = {
  child: ChildId;
  balance: number;
  remainingSeconds: number;
  price: { coins: number; seconds: number };
  warnSeconds: number;
  graceSeconds: number;
  activeLease: PlayLease | null;
  /** Purchased chess time and its price. */
  chess: ChessStateView;
  /** Today's shared gameplay cap (November 22, 2026); absent on a server without it. */
  daily?: DailyPlayView;
};

export type LibraryGame = {
  gameId: string;
  title: string;
  tagline: string | null;
  /** "approved" = parent-approved library game; "own" = this child's own creation. */
  source: "approved" | "own";
  free: boolean;
  playable: boolean;
  status: string;
  artworkUrl: string | null;
  updatedAt: string | null;
  /** Native games only (Game Studio's registry): where the game runs and that it launches as an app, not in a frame. */
  platform?: "macos";
  launch?: "native";
};

/** A one-time native launch link (Game Studio child adapter, lease scope). */
export type NativeTicket = { launchUrl: string; expiresInMs: number; platform: "macos" };
/** Read-only meter view for a native lease: whether the app reported yet and the meter's clock. */
export type NativeStatus = { attached: boolean; ended: boolean; endReason?: string | null; remainingSeconds: number | null; phase: PlayPhase | null; running?: boolean };

export type LibraryView = { child: ChildId; games: LibraryGame[]; canCreate: boolean };

/** A studio heartbeat's wait claim: the plan analysis or build the editor is waiting on (verified upstream by the meter). */
export type WaitClaim = { kind: "plan" | "job"; id: string };

export type TickView = {
  leaseId: string;
  phase: PlayPhase;
  remainingSeconds: number;
  consumedSeconds: number;
  graceRemainingSeconds: number | null;
  warn: boolean;
  ended: boolean;
  endReason: string | null;
  /** How long (ms from this answer) play is authorized without a renewal; the wrapper and the frame freeze at that deadline. */
  authorizedForMs?: number;
  /** `running`: the meter is counting (between running reports); `armed`: a grant was handed, counting starts with the wrapper's running report; `stopped`: not counting. */
  billing?: "running" | "armed" | "stopped";
  /** Sequence number of the grant handed with this answer; the wrapper names it in its running reports. */
  grant?: number;
  /** Studio leases only: the meter's verdict on the heartbeat's wait claim (false = the editor must resume or pause). */
  waiting?: WaitClaim & { attested: boolean; status: string };
};

export type LeaseGrant = {
  child: ChildId;
  lease: PlayLease;
  replaced: string | null;
  remainingSeconds: number;
  warnSeconds: number;
  graceSeconds: number;
  studio: StudioAccess | null;
  /** Chess only: the same-origin gated bundle path for the frame (null for Studio games). */
  content?: { path: string; expiresAt: number } | null;
};

export type Failure = "no-session" | "network" | "unauthorized" | "unavailable" | "bad-response" | "insufficient" | "lease-held" | "no-allowance" | "daily-cap";
export type Outcome<T> = { ok: true; value: T } | { ok: false; failure: Failure; status?: number; detail?: unknown };

export type GamesClientDeps = { fetchImpl?: typeof fetch; now?: () => number };

export function createGamesClient(deps: GamesClientDeps = {}) {
  const doFetch = deps.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const now = deps.now ?? (() => Date.now());
  let cached: GamesSession | null = null;

  async function session(child: ChildId, signal?: AbortSignal): Promise<GamesSession | null> {
    if (cached && cached.child === child && cached.expiresAt - now() > SESSION_REFRESH_MARGIN_MS) return cached;
    cached = null;
    try {
      const res = await doFetch(GAMES_SESSION_PATH, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ childId: child }), signal });
      if (!res.ok) return null;
      const payload = (await res.json()) as GamesSession;
      if (payload?.child !== child || typeof payload.token !== "string") return null;
      cached = payload;
      return payload;
    } catch {
      return null;
    }
  }

  function failureFor(status: number): Failure {
    if (status === 401 || status === 403) return "unauthorized";
    if (status === 503 || status === 502 || status === 504) return "unavailable";
    return "bad-response";
  }

  async function familyCall<T>(child: ChildId, path: string, init: RequestInit & { signal?: AbortSignal }): Promise<Outcome<T>> {
    const info = await session(child, init.signal);
    if (!info) return { ok: false, failure: "no-session" };
    let res: Response;
    try {
      res = await doFetch(path, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${info.token}` }, cache: "no-store" });
    } catch {
      return { ok: false, failure: "network" };
    }
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      /* no body */
    }
    if (!res.ok) {
      if (res.status === 401) cached = null;
      const reason = typeof body === "object" && body !== null ? (body as { error?: unknown; reason?: unknown }).error ?? (body as { reason?: unknown }).reason : null;
      if (res.status === 409 && reason === "lease-held") return { ok: false, failure: "lease-held", status: 409, detail: body };
      // Daily gameplay cap (November 22, 2026): checked before the generic 402/409 mapping — never a purchase prompt.
      if (reason === "daily-cap") return { ok: false, failure: "daily-cap", status: res.status, detail: body };
      if (res.status === 402 || reason === "no-allowance") return { ok: false, failure: "no-allowance", status: res.status, detail: body };
      if (res.status === 409) return { ok: false, failure: "insufficient", status: 409, detail: body };
      return { ok: false, failure: failureFor(res.status), status: res.status, detail: body };
    }
    return { ok: true, value: body as T };
  }

  async function studioCall<T>(studio: StudioAccess, path: string, init: RequestInit & { signal?: AbortSignal } = {}): Promise<Outcome<T>> {
    let res: Response;
    try {
      res = await doFetch(`${studio.url}${path}`, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${studio.token}` }, cache: "no-store", mode: "cors" });
    } catch {
      return { ok: false, failure: "network" };
    }
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      /* no body */
    }
    if (!res.ok) return { ok: false, failure: res.status === 402 || res.status === 410 ? "no-allowance" : failureFor(res.status), status: res.status, detail: body };
    return { ok: true, value: body as T };
  }

  return {
    session,
    reset() {
      cached = null;
    },
    state: (child: ChildId, signal?: AbortSignal) => familyCall<PlayStateView>(child, PLAY_STATE_PATH, { signal }),
    /** One explicit block purchase: the Studio block (`paid`, default) or 15 minutes of chess (`chess`, its own route). */
    purchase: (child: ChildId, idempotencyKey: string, signal?: AbortSignal, budgetKind: "paid" | "chess" = "paid", purpose?: PurchasePurpose) =>
      familyCall<{ purchase: unknown; replayed: boolean; remainingSeconds: number; balance: number }>(child, budgetKind === "chess" ? PLAY_CHESS_PURCHASES_PATH : PLAY_PURCHASES_PATH, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // `purpose: "edit"` only from the Studio editor (a Studio block for creating/editing); chess never sends one.
        body: JSON.stringify(budgetKind === "paid" && purpose === "edit" ? { idempotencyKey, purpose } : { idempotencyKey }),
        signal,
      }),
    lease: (child: ChildId, input: { gameId?: string; mode: "play" | "edit"; takeover?: boolean; device?: string }, signal?: AbortSignal) =>
      familyCall<LeaseGrant>(child, PLAY_LEASES_PATH, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input), signal }),
    release: (child: ChildId, leaseId: string, reason: string, signal?: AbortSignal) =>
      familyCall<{ ok: true; ended: boolean }>(child, `${PLAY_LEASES_PATH}/${encodeURIComponent(leaseId)}/release`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
        keepalive: true,
        signal,
      }),
    library: (studio: StudioAccess, signal?: AbortSignal) => studioCall<LibraryView>(studio, "/v1/library", { signal }),
    contentUrl: (studio: StudioAccess, leaseId: string, gameId: string) =>
      `${studio.url}/v1/play/${encodeURIComponent(leaseId)}/${encodeURIComponent(gameId)}/index.html?credential=${encodeURIComponent(studio.token)}`,
    tick: (studio: StudioAccess, leaseId: string, input: { active: boolean; hidden: boolean; paused: boolean; foreground?: boolean; grant?: number | null; runMs?: number | null; waiting?: WaitClaim | null }, signal?: AbortSignal) =>
      studioCall<TickView>(studio, `/v1/play/${encodeURIComponent(leaseId)}/tick`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input), signal }),
    /** `frameStopped`: the wrapper attests the game frame was frozen/removed (guard acknowledgment received) BEFORE this request — the meter may then let a successor start without waiting out the handed deadline. */
    end: (studio: StudioAccess, leaseId: string, reason: string, frameStopped = false, observed: { grant: number | null; runMs: number } | null = null, signal?: AbortSignal) =>
      studioCall<TickView>(studio, `/v1/play/${encodeURIComponent(leaseId)}/end`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason, frameStopped, grant: observed?.grant ?? null, runMs: observed?.runMs ?? null }), keepalive: true, signal }),
    /** Native games: a one-time launch link for THIS lease (the Games page origin only; never carries the credential). */
    nativeTicket: (studio: StudioAccess, leaseId: string, signal?: AbortSignal) =>
      studioCall<NativeTicket>(studio, `/v1/native/${encodeURIComponent(leaseId)}/ticket`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal }),
    nativeStatus: (studio: StudioAccess, leaseId: string, signal?: AbortSignal) => studioCall<NativeStatus>(studio, `/v1/native/${encodeURIComponent(leaseId)}/status`, { signal }),
    /** Whether THIS browser runs on the family Mac that hosts Game Studio (decided by Game Studio from the tailnet device address). */
    nativeDevice: (studio: StudioAccess, signal?: AbortSignal) => studioCall<{ thisMac: boolean }>(studio, "/v1/native/device", { signal }),
    projects: (studio: StudioAccess, signal?: AbortSignal) => studioCall<{ projects: StudioProject[] }>(studio, "/v1/studio/projects", { signal }),
    project: (studio: StudioAccess, id: string, signal?: AbortSignal) => studioCall<StudioProject>(studio, `/v1/studio/projects/${encodeURIComponent(id)}`, { signal }),
    createProject: (studio: StudioAccess, prompt: string) =>
      studioCall<{ project: StudioProject; job: StudioJob }>(studio, "/v1/studio/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt }) }),
    iterateProject: (studio: StudioAccess, id: string, prompt: string) =>
      studioCall<{ plan: StudioPlan }>(studio, `/v1/studio/projects/${encodeURIComponent(id)}/iterate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt }) }),
    plan: (studio: StudioAccess, id: string, signal?: AbortSignal) => studioCall<StudioPlan>(studio, `/v1/studio/plans/${encodeURIComponent(id)}`, { signal }),
    clarifyPlan: (studio: StudioAccess, id: string, answers: { question: string; answer: string }[]) =>
      studioCall<{ plan: StudioPlan }>(studio, `/v1/studio/plans/${encodeURIComponent(id)}/clarify`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answers }) }),
    approvePlan: (studio: StudioAccess, id: string) =>
      studioCall<{ plan: StudioPlan; job: StudioJob | null }>(studio, `/v1/studio/plans/${encodeURIComponent(id)}/approve`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmPlanId: id }) }),
    job: (studio: StudioAccess, id: string, signal?: AbortSignal) => studioCall<StudioJob>(studio, `/v1/studio/jobs/${encodeURIComponent(id)}`, { signal }),
  };
}

export type StudioProject = {
  id: string;
  title: string;
  prompt: string;
  status: string;
  currentVersionId: string | null;
  versionCount: number;
  latestJobId: string | null;
  latestPlanId: string | null;
  updatedAt: string;
  latestJob?: StudioJob | null;
};

export type StudioPlan = {
  id: string;
  projectId: string;
  /** analyzing | analysis_failed | awaiting_clarification | awaiting_approval | running | failed | completed */
  status: string;
  request: string;
  approvedAt: string | null;
  planningError: string | null;
  requirements: string[];
  assumptions: string[];
  questions: { text: string; kind: "material" | "informational" }[];
  materialQuestionsOpen: boolean;
  clarifications: { question: string; answer: string }[];
  steps: { index: number; title: string | null; instruction: string | null; status: string }[];
};

export type StudioJob = { id: string; projectId: string; status: string; error: string | null; versionId: string | null; createdAt: string; completedAt: string | null };

export type GamesClient = ReturnType<typeof createGamesClient>;

export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `k-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

/** A stable per-browser device label for lease hand-over messages; content-free. */
export function deviceLabel(): string {
  if (typeof navigator === "undefined") return "device";
  const ua = navigator.userAgent;
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && typeof navigator.maxTouchPoints === "number" && navigator.maxTouchPoints > 1)) return "tablet";
  if (/iPhone|Android/.test(ua)) return "phone";
  return "computer";
}

/**
 * Daily gameplay cap (November 22, 2026): did the lease the meter just stopped at its budget stop at TODAY'S CAP (not
 * at the end of bought time)? Family decides, from server numbers only. The meter's final report may still be in
 * flight (chess ends at once, its report is sent asynchronously), so this reads Family's state up to `attempts` times:
 *   - today's settled gameplay is at the limit → the cap;
 *   - Family still holds this lease and records that the DAILY room set its budget (`limitedBy`) → the cap;
 *   - Family no longer holds this lease (its report landed) and the day is not blocked → not the cap.
 * Returns the day view when it is the cap, null otherwise (also when Family cannot be read: the ordinary end screen
 * stays, and any purchase from it is still refused by the server before a debit).
 */
export async function dailyStopFor(
  client: Pick<GamesClient, "state">,
  child: ChildId,
  leaseId: string,
  opts: { attempts?: number; waitMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<DailyPlayView | null> {
  const attempts = opts.attempts ?? 6;
  const waitMs = opts.waitMs ?? 1000;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let i = 0; i < attempts; i += 1) {
    const s = await client.state(child);
    if (s.ok) {
      const daily = s.value.daily;
      if (daily?.blocked) return daily;
      const held = s.value.activeLease && s.value.activeLease.id === leaseId ? s.value.activeLease : null;
      if (held && held.limitedBy === "daily-cap" && daily) return { ...daily, blocked: true };
      if (!held) return null;
    }
    if (i < attempts - 1) await sleep(waitMs);
  }
  return null;
}
