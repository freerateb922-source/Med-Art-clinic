#!/usr/bin/env bash
set -euo pipefail
umask 077
if [[ -n "${DATABASE_URL:-}" || "${NODE_ENV:-}" = production ]]; then
  echo "Run only in an isolated test environment without DATABASE_URL" >&2
  exit 1
fi
bin="${PG_BINDIR:-$(pg_config --bindir)}"
for program in initdb postgres pg_ctl; do test -x "$bin/$program"; done
work=$(mktemp -d /tmp/medart-pg.XXXXXXXX)
cluster="$work/data"
cleanup(){
 if [[ -f "$cluster/postmaster.pid" ]]; then
   "$bin/pg_ctl" -D "$cluster" -m fast -w stop >/dev/null || return
 fi
 rm -rf -- "$work"
}
trap cleanup EXIT
openssl rand -hex 32 > "$work/pw"
port=$(node -e "const s=require('net').createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")
"$bin/initdb" -D "$cluster" --no-locale -E UTF8 --auth-local=reject --auth-host=scram-sha-256 --pwfile="$work/pw" -U ma_test >"$work/init.log"
start_cluster(){
"$bin/pg_ctl" -D "$cluster" -l "$work/server.log" -o "-p $port -c listen_addresses=127.0.0.1 -c unix_socket_directories='' -c max_connections=40" -w start >/dev/null || { cat "$work/server.log"; exit 1; }
}
start_cluster
lab(){ env -i PATH="$PATH" MA_TEST_DIR="$work" MA_TEST_PORT="$port" node "$@"; }
if [[ "${1:-}" == auth ]]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=localhost' -addext 'subjectAltName=IP:127.0.0.1,DNS:localhost' -keyout "$work/key" -out "$work/cert" 2>/dev/null
  env -i PATH="$PATH" MA_TEST_DIR="$work" MA_TEST_PORT="$port" CHROMIUM="${CHROMIUM:-}" NODE_EXTRA_CA_CERTS="$work/cert" node tests/auth.mjs
  exit
fi
lab tests/postgres.mjs

lab tests/cluster-check.mjs before
"$bin/pg_ctl" -D "$cluster" -m fast -w stop >/dev/null
lab tests/cluster-check.mjs copy
cluster="$work/restored"
start_cluster
lab tests/cluster-check.mjs after
