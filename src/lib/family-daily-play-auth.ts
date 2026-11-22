// ---------------------------------------------------------------------------
// Who may approve extra daily gameplay (November 22, 2026): the owner's parent
// session only — the same account rule as every parent tool
// (`evaluateParentLearningAccess`). Not the shared child/tracker account, not
// a child games bearer, not the trusted-runtime token, not the release key and
// not the direct Family approval endpoint (`/api/family/review-approvals`),
// which stays limited to submissions. A cross-site browser request is refused
// too: the body must be JSON and a present Origin must be this app's origin.
//
// Pure (no Next/Auth imports) so the decision is unit-tested directly.
// ---------------------------------------------------------------------------

import { evaluateParentLearningAccess } from "./access.ts";

export type DailyApprovalAccess =
  | { allowed: true; approvedBy: string }
  | { allowed: false; status: 401 | 403 | 415; error: string };

/** Host (`name[:port]`) of an Origin header value, or null when it is not a valid http(s) origin. */
function originHost(origin: string): string | null {
  try {
    const u = new URL(origin);
    return u.protocol === "https:" || u.protocol === "http:" ? u.host.toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * `requestHosts`: the host(s) this request was addressed to — the `Host` header, `X-Forwarded-Host` set by the platform's
 * proxy, and the handler's own URL host. A present Origin must name one of them (same site). Comparing against the
 * handler's URL alone was wrong behind a proxy: the synthetic browser probe (PL15) saw a same-site approval refused.
 */
export function evaluateDailyApprovalAccess(input: {
  session: { user?: { email?: string | null } | null } | null;
  requestHosts: (string | null | undefined)[];
  origin: string | null;
  contentType: string | null;
}): DailyApprovalAccess {
  const access = evaluateParentLearningAccess(input.session as Parameters<typeof evaluateParentLearningAccess>[0]);
  if (!access.allowed) return { allowed: false, status: access.status, error: access.error };
  if (input.origin !== null) {
    const host = originHost(input.origin);
    const hosts = input.requestHosts.flatMap((h) => (typeof h === "string" ? h.split(",") : [])).map((h) => h.trim().toLowerCase()).filter(Boolean);
    if (!host || !hosts.includes(host)) return { allowed: false, status: 403, error: "Forbidden" };
  }
  if (!input.contentType || !/^application\/json\b/i.test(input.contentType)) return { allowed: false, status: 415, error: "Body must be JSON" };
  return { allowed: true, approvedBy: access.adminEmail };
}
