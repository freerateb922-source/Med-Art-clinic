set -e
export DEMO_PASSWORD=$(openssl rand -hex 12) PORT=4199 CHROMIUM=/tmp/chromium BACKUP_KEY=$(openssl rand -hex 32) CONSENT_KEY=$(openssl rand -hex 32) BACKUP_DIR=$(mktemp -d)
node dist/server.js --demo --test-db >"$BACKUP_DIR/server.log" 2>&1 &
pid=$!
trap 'kill $pid' EXIT
for i in {1..150};do grep -q http "$BACKUP_DIR/server.log" && break;sleep .25;done
python tests/consent.py
python tests/recovery.py
file=$(ls -t "$BACKUP_DIR"/*.mab |head -1)
node dist/restore.js "$file" "$BACKUP_DIR/recovered"
node --input-type=module <<'JS'
import {PGlite} from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import {verify} from './dist/recovery.js'
const db=new PGlite(process.env.BACKUP_DIR+'/recovered')
assert.equal((await verify(db)).signed_forms,1)
assert.equal((await db.query('select * from sessions')).rows.length,0)
assert.equal((await db.query("select sum(case when kind='refund' then -amount else amount end)::text net from transactions")).rows[0].net,'14000')
await db.close()
console.log('Reopened restored disk database, sessions cleared, AED 140 net verified')
JS
