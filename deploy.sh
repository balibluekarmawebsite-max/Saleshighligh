#!/usr/bin/env bash
#
# Deploy the BK Sales Dashboard. Runs AS the `bkdash` user.
#   - GitHub Actions SSHes in as bkdash and runs this script.
#   - By hand:  sudo -u bkdash bash /home/bkdash/Saleshighligh/deploy.sh
#
# It refuses to run as root (running as root in bkdash's folder is what caused
# every ownership/permission problem), pulls, installs, migrates, builds, and
# then does a clean single-process restart on :3000 — tracking the real PID so a
# stale process can never keep serving a deleted build.

set -euo pipefail
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:$PATH"

APP_DIR="/home/bkdash/Saleshighligh"
BRANCH="claude/bk-sales-dashboard-report-xsw5me"
PORT=3000
LOG="$APP_DIR/dashboard.log"
PIDFILE="$APP_DIR/.dashboard.pid"

if [ "$(id -un)" != "bkdash" ]; then
  echo "Refusing to run as $(id -un). Run as bkdash:  sudo -u bkdash bash $0" >&2
  exit 1
fi

cd "$APP_DIR"

echo "[1/5] git pull"
git pull origin "$BRANCH"

echo "[2/5] npm ci"
npm ci --no-audit --no-fund

echo "[3/5] prisma migrate deploy"
npx prisma migrate deploy

echo "[4/5] next build (the running server keeps serving until the restart)"
# Pin the Next build id to the deployed commit so an unchanged redeploy reuses the
# same chunk / server-action ids — this is what stops the "Loading chunk failed" /
# "Failed to find Server Action" errors that hit tabs opened before a deploy.
export SOURCE_COMMIT="$(git rev-parse HEAD 2>/dev/null || echo "")"
echo "    build id = ${SOURCE_COMMIT:-<next default>}"

# Keep the PREVIOUS build's client chunks so a browser tab opened before this
# deploy can still fetch its assets during the rollover (new build writes new
# hashes; old tabs still ask for the old ones). We snapshot, build, then merge the
# old files back WITHOUT clobbering any new ones.
rm -rf .next-prev-static 2>/dev/null || true
if [ -d .next/static ]; then cp -a .next/static .next-prev-static || true; fi

npm run build

if [ -d .next-prev-static ]; then
  cp -rn .next-prev-static/. .next/static/ 2>/dev/null || true
  rm -rf .next-prev-static 2>/dev/null || true
fi

echo "[5/5] restart on :$PORT"
# Stop the process this script started last time (exact PID), then free the port
# as a fallback in case the PID file is missing/stale.
if [ -f "$PIDFILE" ]; then
  OLDPID="$(cat "$PIDFILE" 2>/dev/null || true)"
  if [ -n "${OLDPID:-}" ] && kill -0 "$OLDPID" 2>/dev/null; then
    kill "$OLDPID" 2>/dev/null || true
    sleep 3
    kill -0 "$OLDPID" 2>/dev/null && kill -9 "$OLDPID" 2>/dev/null || true
  fi
fi
# Also free the port directly via its listener PID — handles a stale process with
# no PID file (e.g. one started by hand before this script existed). bkdash can
# see its own :PORT process in ss without root.
PORTPID="$(ss -ltnpH "sport = :${PORT}" 2>/dev/null | grep -oP 'pid=\K[0-9]+' | head -1 || true)"
if [ -n "${PORTPID:-}" ]; then
  kill "$PORTPID" 2>/dev/null || true
  sleep 2
  kill -0 "$PORTPID" 2>/dev/null && kill -9 "$PORTPID" 2>/dev/null || true
fi
if command -v fuser >/dev/null 2>&1; then fuser -k "${PORT}/tcp" 2>/dev/null || true; sleep 2; fi

# Start detached in its own session and record the REAL server PID: the inner
# bash writes its own PID, then exec's npm (keeping that PID) so the PID file
# points at the live process, not a short-lived wrapper.
PORT="$PORT" setsid bash -c "echo \$\$ > '$PIDFILE'; exec npm start" >"$LOG" 2>&1 </dev/null &
sleep 6

CODE="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${PORT}/login" || echo 000)"
echo "deployed — /login -> HTTP $CODE (200 or 307 means the server is up). Log: $LOG"
if [ "$CODE" != "200" ] && [ "$CODE" != "307" ]; then
  echo "WARNING: server did not come up healthy. Last log lines:" >&2
  tail -n 20 "$LOG" >&2 || true
  exit 1
fi
