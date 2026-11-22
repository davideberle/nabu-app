#!/bin/sh
# Daily gameplay cap — reproducible isolated harness run (November 22, 2026; PL13–PL15 round 2, PL16–PL17 round 3,
# browser harness hardened round 4).
# Runs the daily-cap suites against an ISOLATED copy of the Game Studio child adapter and of the native Deimos authority
# harness, on temp SQLite files and a fake clock, and writes raw typed observations to $1 (a new, empty directory):
#   1. src/lib/family-daily-play.test.ts + src/lib/family-daily-play-joined.test.ts   (PL01–PL13 native half)
#   2. src/lib/family-play-joined.test.ts, PL13/PL14/PL16 only, run alone (browser grant/observation path)
#   3. with --ui (needs a fresh `npm run build`; muted headless Chrome): scripts/daily-cap-gate/probe-selftest.mjs
#      (harness self-test: bounded failure, own-process cleanup), scripts/daily-cap-gate/ui-probe.mjs (PL15) and
#      scripts/daily-cap-gate/pl17-midnight-probe.mjs twice (PL17: meter clock −2.5 s and +2.5 s, 300 ms authority delay)
# The meter is the CANDIDATE copy (save-tail measurement): $STUDIO/server/child-play-adapter.mjs, hash taken at run time.
# No network beyond loopback, no live service, no real child, wallet, credential or audio. Usage:
#   scripts/daily-cap-gate/run-observations.sh <out-dir> [--ui] [<studio-copy-dir>]
# Progress: $OUT/progress.log gets one line as each step starts and ends; each browser probe also writes
# $OUT/<probe>/<pl15|pl17>-progress.log line by line (phase, DevTools command, wait) and ends itself within its budget
# (PL15 240 s, PL17 360 s, self-test 300 s), stopping only the process groups it started ($OUT/<probe>/*-pids.json).
# Works inside a macOS sandbox (Clavus case sessions): the probes detect it and run Chrome without its own sandbox.
set -eu
OUT="${1:?output directory required}"
UI=0
STUDIO="$HOME/Projects/worktrees/family-daily-cap-20261122-studio-candidate"
shift
for a in "$@"; do if [ "$a" = "--ui" ]; then UI=1; else STUDIO="$a"; fi; done
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
mkdir -p "$OUT"
[ -z "$(ls -A "$OUT")" ] || { echo "output directory must be empty: $OUT" >&2; exit 2; }
OUT="$(cd "$OUT" && pwd)"
progress() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $*" >> "$OUT/progress.log"; }
fail() { progress "FAILED $1"; echo "$1 failed — see $2" >&2; exit 1; }
progress "start pid=$$ ui=$UI studio=$STUDIO sandbox=${CLAVUS_CASE_SANDBOX:-none}"
export FAMILY_STUDIO_ADAPTER="$STUDIO/server/child-play-adapter.mjs"
export FAMILY_STUDIO_ADAPTER_SHA256="$(shasum -a 256 "$FAMILY_STUDIO_ADAPTER" | cut -d' ' -f1)"
echo "$FAMILY_STUDIO_ADAPTER_SHA256  $FAMILY_STUDIO_ADAPTER" > "$OUT/meter-candidate.sha256"
export FAMILY_NATIVE_HARNESS="$STUDIO/studio_harness"
export DAILY_GATE_OBSERVATIONS="$OUT"
export NABU_DB_DIR="$(mktemp -d)" NO_COLOR=1 FORCE_COLOR=0
trap 'rm -rf "$NABU_DB_DIR"' EXIT
unset TURSO_DATABASE_URL TURSO_AUTH_TOKEN
# Loopback only: a runner's proxy settings must never carry the harness's local requests.
unset HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy NODE_USE_ENV_PROXY
export NO_PROXY="127.0.0.1,localhost,::1" no_proxy="127.0.0.1,localhost,::1"
cd "$ROOT"
progress "> daily suites"
node --test --test-reporter=spec src/lib/family-daily-play.test.ts src/lib/family-daily-play-joined.test.ts > "$OUT/test-output.txt" 2>&1 < /dev/null || fail "daily-cap suites" "$OUT/test-output.txt"
progress "< daily suites"
progress "> PL13/PL14/PL16 browser path"
node --test --test-reporter=spec --test-name-pattern="PL1[346]" src/lib/family-play-joined.test.ts > "$OUT/test-output-pl13-pl14-pl16-browser.txt" 2>&1 < /dev/null || fail "PL13/PL14/PL16 browser probes" "$OUT/test-output-pl13-pl14-pl16-browser.txt"
progress "< PL13/PL14/PL16 browser path"
progress "> meter candidate suites"
(cd "$STUDIO" && node --test --test-reporter=spec server/test/child-play-tail.test.mjs server/test/child-play-adapter.test.mjs server/test/child-play-native.test.mjs) > "$OUT/test-output-meter-candidate.txt" 2>&1 < /dev/null || fail "meter candidate suites" "$OUT/test-output-meter-candidate.txt"
progress "< meter candidate suites"
if [ "$UI" = 1 ]; then
  progress "> probe self-test (progress: $OUT/probe-selftest/*/pl15-progress.log)"
  node scripts/daily-cap-gate/probe-selftest.mjs "$OUT/probe-selftest" 3933 > "$OUT/probe-selftest.log" 2>&1 < /dev/null || fail "probe self-test" "$OUT/probe-selftest.log"
  progress "< probe self-test"
  progress "> PL15 (progress: $OUT/ui-pl15/pl15-progress.log)"
  node scripts/daily-cap-gate/ui-probe.mjs "$OUT/ui-pl15" 3931 > "$OUT/ui-pl15.log" 2>&1 < /dev/null || fail "PL15 UI probe" "$OUT/ui-pl15/pl15-progress.log"
  progress "< PL15"
  progress "> PL17 meter -2.5 s (progress: $OUT/pl17-minus/pl17-progress.log)"
  node scripts/daily-cap-gate/pl17-midnight-probe.mjs "$OUT/pl17-minus" -2500 300 3961 > "$OUT/pl17-minus.log" 2>&1 < /dev/null || fail "PL17 (meter −2.5 s)" "$OUT/pl17-minus/pl17-progress.log"
  progress "< PL17 meter -2.5 s"
  progress "> PL17 meter +2.5 s (progress: $OUT/pl17-plus/pl17-progress.log)"
  node scripts/daily-cap-gate/pl17-midnight-probe.mjs "$OUT/pl17-plus" 2500 300 3941 > "$OUT/pl17-plus.log" 2>&1 < /dev/null || fail "PL17 (meter +2.5 s)" "$OUT/pl17-plus/pl17-progress.log"
  progress "< PL17 meter +2.5 s"
fi
progress "done"
echo "observations written to $OUT"
