import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isChildId } from "@/lib/family-assistant-turn";
import { evaluateDailyApprovalAccess } from "@/lib/family-daily-play-auth";
import { validateDailyApproval } from "@/lib/family-daily-play";
import { NO_STORE, refuse } from "@/lib/family-games-auth";
import { approveDailyPlay } from "@/lib/family-play-db";

/**
 * POST /api/family/parent/daily-play — the parent approves an explicit number of extra gameplay minutes for exactly
 * one child and today (Europe/Zurich) only (daily gameplay cap, November 22, 2026).
 * Body: `{ child, day, minutes, idempotencyKey, expectedApprovedSeconds }`.
 *
 * Owner session only (middleware also refuses tracker-only sessions on the `/api/family/parent/` prefix). It grants
 * no paid time, debits nothing and changes no price: playing still needs bought time. A replay of the same key adds
 * nothing; a past/future day (`stale-day`) or a view older than the stored approved total (`stale-state`) grants
 * nothing (409). The direct Family approval endpoint and the release key cannot reach this route.
 */
export async function POST(request: Request) {
  const session = await auth();
  const access = evaluateDailyApprovalAccess({
    session,
    requestHosts: [request.headers.get("host"), request.headers.get("x-forwarded-host"), new URL(request.url).host],
    origin: request.headers.get("origin"),
    contentType: request.headers.get("content-type"),
  });
  if (!access.allowed) return refuse(access.status, access.error);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return refuse(400, "Body must be JSON");
  }
  const parsed = validateDailyApproval(body);
  if (!parsed.ok) return refuse(400, parsed.error);
  if (!isChildId(parsed.value.child)) return refuse(400, "unknown child");
  const outcome = await approveDailyPlay({
    personId: parsed.value.child,
    day: parsed.value.day,
    minutes: parsed.value.minutes,
    idempotencyKey: parsed.value.idempotencyKey,
    expectedApprovedSeconds: parsed.value.expectedApprovedSeconds,
    approvedBy: access.approvedBy,
    approvalId: `dpa-${randomUUID()}`,
  });
  if (!outcome.ok) return NextResponse.json({ error: outcome.reason, ...outcome }, { status: 409, headers: NO_STORE });
  return NextResponse.json(outcome, { status: outcome.replayed ? 200 : 201, headers: NO_STORE });
}
