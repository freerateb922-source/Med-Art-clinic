#!/usr/bin/env bash
# Opt-in per Codespace. No changes to port visibility, idle timeout or existing processes.
set -euo pipefail
[[ ${CODESPACES:-} == true && ${CODESPACE_NAME:-} =~ ^[a-z0-9-]+$ ]] || exit 0
cd "$(dirname "$0")/.."
state="$(git rev-parse --absolute-git-dir)/med-art-$CODESPACE_NAME"
[[ ${NODE_ENV:-} != production && -z ${DATABASE_URL:-}${DEMO_PASSWORD:-}${CONSENT_KEY:-}${BACKUP_KEY:-}${BACKUP_DIR:-} ]] || exit 3
umask 077
if [[ ${1:-} == --enable ]]; then
  [[ ${TRIAL_VERIFIER:-} =~ ^[0-9a-f]{32}:[0-9a-f]{64}$ ]] || exit 2
  mkdir -p "$state"
  printf '%s\n' "$TRIAL_VERIFIER" > "$state/verifier"
  echo "Automatic private training enabled in this checkout"
fi
[[ -s "$state/verifier" ]] || exit 0
read -r TRIAL_VERIFIER < "$state/verifier"
[[ $TRIAL_VERIFIER =~ ^[0-9a-f]{32}:[0-9a-f]{64}$ ]] || exit 2
exec 9>"$state/launch.lock"
flock -n 9 || { echo "Launch already in progress"; exit 0; }
url="https://$CODESPACE_NAME-4173.app.github.dev"
ready() {
  curl -fs --max-time 2 http://127.0.0.1:4173/config | grep -q '"demo":true'
}
if ready; then echo "Already running $url"; exit 0; fi
if curl -s --max-time 2 -o /dev/null http://127.0.0.1:4173/; then
  echo "Port 4173 is busy. No process was stopped."; exit 4
fi
if [[ ! -x node_modules/.bin/tsc || ! -x node_modules/.bin/esbuild ]]; then
  npm ci --no-audit --no-fund
fi
npm run build
export PORT=4173 TRIAL_VERIFIER
nohup node dist/server.js --demo --test-db --private-trial </dev/null >"$state/server.log" 2>&1 9>&- &
pid=$!
for ((i=0;i<60;i++)); do
  if ready; then echo "Ready $url"; exit 0; fi
  kill -0 "$pid" 2>/dev/null || break
  sleep 1
done
echo "Check $state/server.log"; exit 5
