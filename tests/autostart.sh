#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export CODESPACES=true CODESPACE_NAME="check-$$"
state="$(git rev-parse --absolute-git-dir)/med-art-$CODESPACE_NAME"
start() { bash scripts/private-start.sh "$@"; }
trap 'if [[ -n ${pid:-} ]]; then kill "$pid" || true; fi; rm -f "$state/verifier" "$state/server.log" "$state/launch.lock"; rmdir "$state" || true' EXIT
start
[[ ! -d $state ]]
if TRIAL_VERIFIER=invalid start --enable; then exit 1; fi
export TRIAL_VERIFIER="$(node -e "const hex=n=>require('crypto').randomBytes(n).toString('hex');console.log(hex(16)+':'+hex(32))")"
if NODE_ENV=production start --enable; then exit 1; fi
[[ ! -d $state ]]
if curl -s -o /dev/null http://127.0.0.1:4173; then exit 1; fi
start --enable &
unset TRIAL_VERIFIER
first=$!
sleep 1
start | grep 'already in progress'
wait "$first"
pid=$(pgrep -f '^node dist/server.js --demo --test-db --private-trial$' | while read -r p; do if grep -zqx "CODESPACE_NAME=$CODESPACE_NAME" "/proc/$p/environ"; then echo "$p"; fi; done)
[[ $pid =~ ^[0-9]+$ ]]
start | grep 'Already running'
kill -0 "$pid"
[[ $(stat -c %a "$state/verifier") == 600 ]]
echo "PASS"
