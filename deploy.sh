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

echo "[1/6] git pull"
PREV_HEAD="$(git rev-parse HEAD 2>/dev/null || echo "")"
git pull origin "$BRANCH"

echo "[2/6] sync systemd cron units (timers + services) from the repo"
# A normal deploy only rebuilds + restarts the app, so a repo-only edit to a cron
# unit (e.g. a *.timer schedule change) never reaches the VPS — which is exactly
# how the daily-report email schedule silently went stale for days. Here we
# re-apply each cron unit whose INSTALLED timer differs from the repo's, or whose
# unit files changed in this pull. bkdash can read the 0644 *.timer files (only
# the secret-bearing *.service is 0600), so the drift check needs no privilege;
# applying it does, so we call the installer via `sudo -n` and, if that isn't
# permitted, stop with the exact command rather than deploy over a drifted
# schedule. Set ALLOW_UNIT_DRIFT=1 to deploy the app anyway.
if command -v systemctl >/dev/null 2>&1; then
  pending=""
  for u in daily-report scraper-check weekly-sync; do
    installer="$APP_DIR/deploy/install-$u.sh"
    repo_timer="$APP_DIR/deploy/bk-$u.timer"
    inst_timer="/etc/systemd/system/bk-$u.timer"
    [ -f "$installer" ] || continue
    need=0
    if [ ! -f "$inst_timer" ]; then
      need=1                                    # not installed on this host yet
    elif [ -f "$repo_timer" ] && ! cmp -s "$repo_timer" "$inst_timer"; then
      need=1                                    # installed timer drifted from the repo
    elif [ -n "$PREV_HEAD" ] && ! git diff --quiet "$PREV_HEAD" HEAD -- \
         "deploy/bk-$u.timer" "deploy/bk-$u.service" "deploy/install-$u.sh" 2>/dev/null; then
      need=1                                    # a unit file changed in this pull
    fi
    if [ "$need" != 1 ]; then
      echo "    bk-$u: up to date"
      continue
    fi
    echo "    bk-$u: changed -> applying deploy/install-$u.sh"
    if out="$(sudo -n bash "$installer" 2>&1)"; then
      echo "    bk-$u: synced"
    else
      echo "    bk-$u: could not apply automatically" >&2
      printf '%s\n' "$out" | tail -n 3 | sed 's/^/        /' >&2
      pending="$pending $u"
    fi
  done
  if [ -n "$pending" ]; then
    {
      echo ""
      echo "systemd cron unit(s) changed but could not be installed automatically:$pending"
      echo "Apply once by hand (then re-deploy):"
      for u in $pending; do echo "    sudo bash $APP_DIR/deploy/install-$u.sh"; done
      echo "…or let bkdash sync them hands-off — add with 'sudo visudo -f /etc/sudoers.d/bkdash-deploy':"
      for u in $pending; do echo "    bkdash ALL=(root) NOPASSWD: /usr/bin/bash $APP_DIR/deploy/install-$u.sh"; done
    } >&2
    if [ "${ALLOW_UNIT_DRIFT:-0}" = 1 ]; then
      echo "  ALLOW_UNIT_DRIFT=1 set -> continuing despite drift." >&2
    else
      echo "  (set ALLOW_UNIT_DRIFT=1 to deploy the app anyway.)" >&2
      exit 1
    fi
  fi
else
  echo "    systemctl not found -> skipping unit sync"
fi

echo "[3/6] npm ci"
npm ci --no-audit --no-fund

echo "[4/6] prisma migrate deploy"
npx prisma migrate deploy

echo "[5/6] next build (the running server keeps serving until the restart)"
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
  # -a preserves the old files' timestamps (so the prune below can find them);
  # -n never clobbers a file the new build just wrote.
  cp -an .next-prev-static/. .next/static/ 2>/dev/null || true
  rm -rf .next-prev-static 2>/dev/null || true
  # Prune retained chunks older than 7 days so .next/static can't grow without
  # bound across deploys. The current build's files have a fresh mtime and are
  # kept; a tab left open longer than 7 days simply reloads.
  find .next/static -type f -mtime +7 -delete 2>/dev/null || true
fi

echo "[6/6] restart on :$PORT"
# IMPORTANT: there must be exactly ONE supervisor of :$PORT. If the systemd unit
# (deploy/bk-dashboard.service) is installed and running, let systemd own the
# process — otherwise this script's own kill+start would fight systemd's
# Restart=always over the port. Fall back to the self-managed process only when
# systemd is NOT supervising the app.
if command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet bk-dashboard 2>/dev/null; then
  echo "    supervised by systemd → systemctl restart bk-dashboard"
  if ! sudo -n systemctl restart bk-dashboard 2>/dev/null; then
    echo "ERROR: the bk-dashboard service is active but this user can't restart it" >&2
    echo "  non-interactively. Finish the deploy with:" >&2
    echo "      sudo systemctl restart bk-dashboard" >&2
    echo "  (or grant bkdash a sudoers rule for exactly this unit)." >&2
    exit 1
  fi
else
  # Self-managed fallback (no systemd unit): stop the process this script started
  # last time (exact PID), then free the port in case the PID file is stale.
  if [ -f "$PIDFILE" ]; then
    OLDPID="$(cat "$PIDFILE" 2>/dev/null || true)"
    if [ -n "${OLDPID:-}" ] && kill -0 "$OLDPID" 2>/dev/null; then
      kill "$OLDPID" 2>/dev/null || true
      sleep 3
      kill -0 "$OLDPID" 2>/dev/null && kill -9 "$OLDPID" 2>/dev/null || true
    fi
  fi
  # Also free the port directly via its listener PID — handles a stale process
  # with no PID file. bkdash can see its own :PORT process in ss without root.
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
fi
sleep 6

CODE="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${PORT}/login" || echo 000)"
echo "deployed — /login -> HTTP $CODE (200 or 307 means the server is up). Log: $LOG"
if [ "$CODE" != "200" ] && [ "$CODE" != "307" ]; then
  echo "WARNING: server did not come up healthy." >&2
  echo "  (If supervised by systemd:  journalctl -u bk-dashboard -n 30 --no-pager)" >&2
  tail -n 20 "$LOG" >&2 || true
  exit 1
fi
