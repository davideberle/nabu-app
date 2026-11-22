"use client";

// ---------------------------------------------------------------------------
// Native launcher (October 25, 2026) — Deimos Rising plays as a Mac app.
//
// Same Family lease as every paid game (one allowance, one consuming lease per
// child, "Continue here" takeover), but no frame: this page asks Game Studio
// for a ONE-TIME launch link for the lease and shows it as a button. The click
// is an ordinary navigation that macOS hands to the Family app on THIS Mac; the
// app redeems the link on the Mac's own Game Studio service and then meters its
// own gameplay (menus, pauses, background and outages never count).
//
// Where it may run is decided BEFORE any lease: a desktop-Mac browser (user
// agent) is only a first filter; Game Studio then confirms from the tailnet
// device address that this browser runs on the family Mac itself. Any other
// device — another Mac, an iPad, a phone — takes no lease, so a browser game
// running elsewhere and the remaining time stay exactly as they were.
//
// This page never sends meter reports itself. Leaving before the launch button
// was ever clicked releases the lease and closes it at the meter (nothing can
// have run); so does a launch link Game Studio refuses three times in a row
// (the page says so instead of waiting silently). After a click the
// lease belongs to the app: leaving the page leaves the game running there; it
// stops by itself when its time runs out or another game takes over (a click
// that never reached an app leaves a lease that the meter closes unused).
// Devices that are not a desktop Mac never acquire a lease here.
// ---------------------------------------------------------------------------

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DailyPlayView } from "@/lib/family-daily-play";
import { DailyPlayNotice } from "@/components/family/daily-play-notice";
import { cn } from "@/components/ui/nabu";
import { assistantProfileById } from "@/data/family-assistant";
import type { ChildId } from "@/lib/family-assistant-turn";
import { childShellDestinationHref } from "@/lib/family-child-shell";
import { createGamesClient, dailyStopFor, deviceLabel, type LeaseGrant, type NativeStatus, type StudioAccess } from "@/lib/family-games-client";
import { currentNativeSupport, isLaunchUrl } from "@/lib/family-native-games";
import { createLearningClient } from "@/lib/family-learning-client";
import { fireStudioStartAudio } from "@/lib/family-studio-audio";
import { formatPlayClock } from "@/lib/family-play";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-500";
const pillClass = cn("inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-primary px-5 py-2 text-sm font-semibold transition-colors", focusRing);
const boxClass = "m-6 flex max-w-md flex-col gap-3 rounded-3xl border border-primary bg-primary p-5";
/** Refresh the one-time link before its 60 s expiry while nobody clicked it. */
const TICKET_REFRESH_MS = 40_000;
/** A refused or failed link request is retried soon; after this many in a row the page says so and lets the lease go. */
const TICKET_RETRY_MS = 3_000;
const TICKET_ATTEMPTS = 3;
const STATUS_POLL_MS = 2_000;
/** After a click, how long to wait for the app's first report before suggesting what may be wrong. */
const ATTACH_HINT_MS = 20_000;

type Phase =
  | { kind: "checking" }
  | { kind: "unsupported" }
  | { kind: "starting" }
  | { kind: "needs-time" }
  /** Today's shared gameplay cap is reached (November 22, 2026): no lease, no purchase offer; a parent's approval reopens play. */
  | { kind: "daily-cap"; daily: DailyPlayView | null }
  | { kind: "held"; deviceLabel: string | null }
  | { kind: "ready"; grant: LeaseGrant; studio: StudioAccess }
  | { kind: "ended"; reason: string | null; remaining: number | null }
  | { kind: "unavailable"; message: string };

export function NativeLaunchClient({ child, gameId, title }: { child: ChildId; gameId: string; title: string }) {
  const profile = assistantProfileById(child)!;
  const client = useMemo(() => createGamesClient(), []);
  /** Nov 18 (item 16): only for the fire-and-forget unmute at the Studio volume when the child opens the game. */
  const audio = useMemo(() => createLearningClient(), []);
  const [phase, setPhase] = useState<Phase>({ kind: "checking" });
  const [attempt, setAttempt] = useState(0);
  const [takeover, setTakeover] = useState(false);
  const [launchUrl, setLaunchUrl] = useState<string | null>(null);
  /** When the shown link stops working (Game Studio's 60 s), and the same for the link the child last clicked. */
  const launchExpiresAtRef = useRef<number | null>(null);
  const [clickedExpiresAt, setClickedExpiresAt] = useState<number | null>(null);
  const [status, setStatus] = useState<NativeStatus | null>(null);
  const [clickedAt, setClickedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const attachedRef = useRef(false);
  const clickedRef = useRef(false);
  const phaseRef = useRef<Phase>(phase);
  phaseRef.current = phase;
  const gamesHref = childShellDestinationHref("games", child);

  // ---- device check (this Mac only), then the lease ----
  useEffect(() => {
    if (!currentNativeSupport().supported) {
      setPhase({ kind: "unsupported" });
      return;
    }
    const controller = new AbortController();
    setPhase({ kind: "starting" });
    setLaunchUrl(null);
    setStatus(null);
    attachedRef.current = false;
    clickedRef.current = false;
    (async () => {
      const session = await client.session(child, controller.signal);
      if (controller.signal.aborted) return;
      if (!session?.studio) return setPhase({ kind: "unavailable", message: session ? "Game Studio isn't connected yet. Your time is kept." : "Please sign in again." });
      const device = await client.nativeDevice(session.studio, controller.signal);
      if (controller.signal.aborted) return;
      if (!device.ok) return setPhase({ kind: "unavailable", message: "Game Studio isn't reachable from this device right now. Your time is kept." });
      if (!device.value.thisMac) return setPhase({ kind: "unsupported" });
      const grant = await client.lease(child, { gameId, mode: "play", takeover, device: deviceLabel() }, controller.signal);
      if (controller.signal.aborted) return;
      if (!grant.ok) {
        if (grant.failure === "daily-cap") return setPhase({ kind: "daily-cap", daily: (grant.detail as { daily?: DailyPlayView } | undefined)?.daily ?? null });
        if (grant.failure === "no-allowance") return setPhase({ kind: "needs-time" });
        if (grant.failure === "lease-held") {
          const detail = grant.detail as { heldBy?: { deviceLabel: string | null } } | undefined;
          return setPhase({ kind: "held", deviceLabel: detail?.heldBy?.deviceLabel ?? null });
        }
        return setPhase({ kind: "unavailable", message: grant.failure === "unauthorized" ? "Please sign in again." : "Play isn't available right now. Your time is kept." });
      }
      if (grant.value.child !== child) return;
      if (!grant.value.studio) {
        await client.release(child, grant.value.lease.id, "studio-unconfigured");
        return setPhase({ kind: "unavailable", message: "Game Studio isn't connected yet. Your time is kept." });
      }
      setPhase({ kind: "ready", grant: grant.value, studio: grant.value.studio });
    })();
    return () => controller.abort();
  }, [child, gameId, client, attempt, takeover]);

  /**
   * Let go of a lease no app can have taken over: Family first, then the meter — so the meter, seeing it ended,
   * files the zero report Family waits for even if it never ran the lease.
   */
  const closeUnused = useCallback(
    (studio: StudioAccess, leaseId: string, reason: string) =>
      client.release(child, leaseId, reason).finally(() => client.end(studio, leaseId, reason, true, null)),
    [child, client],
  );

  // ---- the one-time launch link, refreshed until the app has it ----
  const leaseId = phase.kind === "ready" ? phase.grant.lease.id : null;
  const studio = phase.kind === "ready" ? phase.studio : null;
  useEffect(() => {
    if (!leaseId || !studio) return;
    let stopped = false;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = (ms: number) => {
      if (!stopped) timer = setTimeout(() => void fetchTicket(), ms);
    };
    const fetchTicket = async () => {
      if (attachedRef.current || document.visibilityState === "hidden") return schedule(TICKET_REFRESH_MS);
      const t = await client.nativeTicket(studio, leaseId);
      if (stopped) return;
      if (t.ok && isLaunchUrl(t.value.launchUrl)) {
        failures = 0;
        launchExpiresAtRef.current = Date.now() + t.value.expiresInMs;
        setLaunchUrl(t.value.launchUrl);
        return schedule(TICKET_REFRESH_MS);
      }
      if (!t.ok && (t.status === 410 || t.status === 403)) return setPhase({ kind: "ended", reason: "ended", remaining: null });
      setLaunchUrl(null);
      // A predecessor still closing (409 pending) is a wait, not a failure.
      if (!t.ok && t.status === 409) return schedule(TICKET_RETRY_MS);
      failures += 1;
      if (failures < TICKET_ATTEMPTS) return schedule(TICKET_RETRY_MS);
      if (clickedRef.current) return schedule(TICKET_REFRESH_MS);
      stopped = true;
      void closeUnused(studio, leaseId, "launch-unavailable");
      setPhase({ kind: "unavailable", message: "Game Studio couldn't confirm your play time just now. Nothing was used — try again in a moment." });
    };
    void fetchTicket();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [leaseId, studio, client, closeUnused]);

  // ---- read-only meter status: has the app attached; the server's clock ----
  useEffect(() => {
    if (!leaseId || !studio) return;
    let stopped = false;
    const poll = async () => {
      const s = await client.nativeStatus(studio, leaseId);
      if (stopped || !s.ok) return;
      setStatus(s.value);
      setNow(Date.now());
      if (s.value.attached) attachedRef.current = true;
      if (s.value.ended) {
        setPhase({ kind: "ended", reason: s.value.endReason ?? null, remaining: s.value.remainingSeconds });
        // The app stopped at its budget: Family says whether that was today's gameplay cap (server numbers only).
        if (s.value.endReason === "exhausted") {
          void dailyStopFor(client, child, leaseId).then((daily) => {
            if (daily) setPhase((p) => (p.kind === "ended" && p.reason === "exhausted" ? { kind: "daily-cap", daily } : p));
          });
        }
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), STATUS_POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [leaseId, studio, client]);

  // ---- leaving: release only a lease no app can have taken over ----
  useEffect(() => {
    return () => {
      const current = phaseRef.current;
      if (current.kind === "ready" && !attachedRef.current && !clickedRef.current) void closeUnused(current.studio, current.grant.lease.id, "left");
    };
  }, [closeUnused]);

  const onLaunchClick = useCallback(() => {
    clickedRef.current = true;
    setClickedAt(Date.now());
    setClickedExpiresAt(launchExpiresAtRef.current);
    // Nov 18 (item 16): the child starts the game on this Mac → Mac mini at the Studio volume. Never awaited; the
    // link's own navigation is untouched.
    fireStudioStartAudio(audio, child);
  }, [audio, child]);
  // The meter's clock once it runs this lease; until then the time Family granted the lease with.
  const clockSeconds = status?.remainingSeconds ?? (phase.kind === "ready" ? phase.grant.remainingSeconds : null);
  // The clicked link ran out before the app took it (e.g. the browser's "Open …?" question stayed open): say so — the
  // button already carries a fresh link. Otherwise, after a while, the general hint.
  const clickedLinkExpired = clickedAt !== null && !status?.attached && clickedExpiresAt !== null && now > clickedExpiresAt;
  const showHint = clickedAt !== null && !status?.attached && !clickedLinkExpired && now - clickedAt > ATTACH_HINT_MS;

  return (
    <div className="flex min-h-dvh flex-col bg-secondary text-primary">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-primary px-3 py-2">
        <Link href={gamesHref} className={cn("inline-flex min-h-11 items-center gap-2 rounded-full border border-primary bg-primary px-4 py-2 text-sm font-medium text-secondary transition-colors hover:bg-secondary", focusRing)}>
          ← Games
        </Link>
        <p className="text-sm font-semibold">{profile.displayName} · {title}</p>
        <p aria-live="polite" className="min-h-11 rounded-full border border-primary bg-primary px-4 py-2 text-sm font-semibold tabular-nums" data-remaining-seconds={clockSeconds ?? ""}>
          ⏱️ {clockSeconds != null ? formatPlayClock(clockSeconds) : "…"}
        </p>
      </header>

      {phase.kind === "checking" || phase.kind === "starting" ? (
        <p className="p-6 text-sm text-tertiary">Getting {title} ready…</p>
      ) : phase.kind === "unsupported" ? (
        <section aria-label="Plays on the Mac" className={boxClass} data-native-unsupported>
          <h2 className="text-xl font-semibold">{title} plays on the family Mac</h2>
          <p className="text-sm text-secondary">It&rsquo;s a Mac app, so it can&rsquo;t start from this device. Open your Games page on the family Mac to play. Nothing was used from your time.</p>
          <Link href={gamesHref} className={cn(pillClass, "bg-primary text-secondary hover:bg-secondary")}>Back to Games</Link>
        </section>
      ) : phase.kind === "needs-time" ? (
        <section aria-label="Buy play time" className={boxClass}>
          <h2 className="text-xl font-semibold">No play time left</h2>
          <p className="text-sm text-secondary">Buy more Game Studio time on your Games page first — only if you choose to.</p>
          <Link href={gamesHref} className={cn(pillClass, "bg-secondary text-primary hover:bg-primary")}>Go to Games</Link>
        </section>
      ) : phase.kind === "daily-cap" ? (
        <section aria-label="Spielzeit heute vorbei" className={boxClass} data-daily-cap>
          <h2 className="text-xl font-semibold">Für heute ist Schluss mit Spielen</h2>
          <DailyPlayNotice daily={phase.daily ?? { day: "", capSeconds: 1800, approvedExtraSeconds: 0, limitSeconds: 1800, usedSeconds: 1800, remainingSeconds: 0, blocked: true, resetsAt: "" }} compact />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className={cn(pillClass, "bg-secondary text-primary hover:bg-primary")} data-daily-retry>↻ Papa hat Ja gesagt</button>
            <Link href={gamesHref} className={cn(pillClass, "bg-primary text-secondary hover:bg-secondary")}>Back to Games</Link>
          </div>
        </section>
      ) : phase.kind === "held" ? (
        <section aria-label="Game open elsewhere" className={boxClass}>
          <h2 className="text-xl font-semibold">You&rsquo;re already playing on {phase.deviceLabel ? `a ${phase.deviceLabel}` : "another screen"}</h2>
          <p className="text-sm text-secondary">Play time is shared, so only one game counts at a time. Continue here instead? The other game will stop.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setTakeover(true)} className={cn(pillClass, "bg-secondary text-primary hover:bg-primary")}>Continue here</button>
            <Link href={gamesHref} className={cn(pillClass, "bg-primary text-secondary hover:bg-secondary")}>Back to Games</Link>
          </div>
        </section>
      ) : phase.kind === "unavailable" ? (
        <section className={boxClass}>
          <h2 className="text-xl font-semibold">Not right now</h2>
          <p className="text-sm text-secondary">{phase.message}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className={cn(pillClass, "bg-secondary text-primary hover:bg-primary")}>↻ Try again</button>
            <Link href={gamesHref} className={cn(pillClass, "bg-primary text-secondary hover:bg-secondary")}>Back to Games</Link>
          </div>
        </section>
      ) : phase.kind === "ended" ? (
        <section aria-label="Play ended" className={boxClass}>
          <h2 className="text-xl font-semibold">{phase.reason === "day-ended" ? "Ein neuer Tag hat begonnen" : phase.reason === "exhausted" ? "Time's up!" : phase.reason === "replaced" ? "You continued in another game" : "This play session is over"}</h2>
          <p className="text-sm text-secondary">{phase.reason === "exhausted" ? "Your play time is used up. Your game was saved." : "Your remaining time is kept."}</p>
          <div className="flex flex-wrap gap-2">
            {phase.reason !== "exhausted" ? <button type="button" onClick={() => setAttempt((n) => n + 1)} className={cn(pillClass, "bg-secondary text-primary hover:bg-primary")}>Play again</button> : null}
            <Link href={gamesHref} className={cn(pillClass, "bg-primary text-secondary hover:bg-secondary")}>Back to Games</Link>
          </div>
        </section>
      ) : (
        <section aria-label={`Open ${title}`} className={boxClass} data-native-launcher data-attached={status?.attached ? "true" : "false"}>
          {status?.attached ? (
            <>
              <h2 className="text-xl font-semibold">{title} is open on this Mac</h2>
              <p className="text-sm text-secondary">Your time counts only while a level is running and the game is in front. Menus, Caps Lock pause and other windows don&rsquo;t count. You can close this page.</p>
            </>
          ) : (
            <>
              <h2 className="text-xl font-semibold">Ready to play {title}</h2>
              <p className="text-sm text-secondary">It opens as an app on this Mac. Your time starts only when a level is running.</p>
              {launchUrl ? (
                <a href={launchUrl} onClick={onLaunchClick} className={cn(pillClass, "bg-secondary text-primary hover:bg-primary")} data-native-launch>
                  ▶ Open {title}
                </a>
              ) : (
                <p className="text-sm text-tertiary">Preparing the launch…</p>
              )}
              {clickedLinkExpired ? <p role="status" className="text-sm text-secondary" data-native-link-expired>That link ran out before {title} opened. Click ▶ Open {title} again — nothing was used.</p> : null}
              {showHint ? <p role="status" className="text-sm text-secondary">Nothing opened? This computer may not have the family {title} app. Ask a parent, or play on the family Mac.</p> : null}
            </>
          )}
          <Link href={gamesHref} className={cn(pillClass, "bg-primary text-secondary hover:bg-secondary")}>Back to Games</Link>
        </section>
      )}
    </div>
  );
}
