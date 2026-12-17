import { PGlite } from "@electric-sql/pglite";
import {
  randomBytes,
  createCipheriv,
  createDecipheriv,
  createHash,
  randomUUID,
} from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  statSync,
  realpathSync,
  linkSync,
  unlinkSync,
  existsSync,
} from "node:fs";
import { join, isAbsolute } from "node:path";
import { unseal } from "./consent.js";
import { exclusive, type Query } from "./db.js";
const header = Buffer.from("MedArt-PGlite-01");
const digest = (b: Buffer) => createHash("sha256").update(b).digest("hex");
function key() {
  const k = process.env.BACKUP_KEY;
  if (
    !k ||
    !/^[a-f0-9]{64}$/i.test(k) ||
    k.toLowerCase() === process.env.CONSENT_KEY?.toLowerCase()
  )
    throw Error("Separate backup key required");
  const raw = Buffer.from(k, "hex");
  if (
    existsSync(".data-consent-key") &&
    readFileSync(".data-consent-key").equals(raw)
  )
    throw Error("Key reuse");
  return raw;
}
function folder() {
  const p = process.env.BACKUP_DIR;
  if (!p || !isAbsolute(p))
    throw Error("Set an absolute private backup directory");
  mkdirSync(p, { mode: 0o700, recursive: true });
  const real = realpathSync(p);
  if (
    real === process.cwd() ||
    real.startsWith(process.cwd() + "/") ||
    statSync(real).mode & 0o077
  )
    throw Error("Use a separate private directory");
  return real;
}
export function pack(data: Buffer) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", key(), iv);
  c.setAAD(header);
  return Buffer.concat([header, iv, c.update(data), c.final(), c.getAuthTag()]);
}
export function unpack(raw: Buffer) {
  if (!raw.subarray(0, header.length).equals(header))
    throw Error("Unknown archive");
  const off = header.length + 12;
  const c = createDecipheriv(
    "aes-256-gcm",
    key(),
    raw.subarray(header.length, off),
  );
  c.setAAD(header);
  c.setAuthTag(raw.subarray(-16));
  return Buffer.concat([c.update(raw.subarray(off, -16)), c.final()]);
}
export async function verify(db: PGlite) {
  const query = async (sql: string) => (await db.query<any>(sql)).rows;
  const counts: Record<string, number> = {};
  for (const table of [
    "patients",
    "appointments",
    "visits",
    "transactions",
    "invoices",
    "issued_forms",
    "signed_forms",
    "accounts",
  ]) {
    counts[table] = (await query("select count(*)::int n from " + table))[0].n;
  }
  for (const m of await query("select name,digest from migrations")) {
    if (
      !/^\d{3}\.sql$/.test(m.name) ||
      digest(readFileSync("migrations/" + m.name)) !== m.digest
    )
      throw Error("Migration mismatch");
  }
  const records = await query(
    `select f.ref,f.digest,f.snapshot,f.pdf,f.visit,a.patient,s.payload,s.digest checksum from issued_forms f join visits v on v.id=f.visit join appointments a on a.id=v.appointment left join signed_forms s on s.form=f.id`,
  );
  if (
    records.length !== counts.issued_forms ||
    records.filter((r) => r.payload).length !== counts.signed_forms
  )
    throw Error("Missing link");
  for (const r of records) {
    const snap = JSON.parse(unseal(r.snapshot, r.ref + "data").toString());
    if (
      snap.patient !== r.patient ||
      snap.visit !== r.visit ||
      snap.ref !== r.ref ||
      digest(unseal(r.pdf, r.ref + "pdf")) !== r.digest ||
      (r.payload && digest(unseal(r.payload, r.ref + "signed")) !== r.checksum)
    )
      throw Error("Document mismatch");
  }
  const invalid = await query(
    `select i.id from invoices i join visits v on v.id=i.visit join appointments a on a.id=v.appointment left join transactions t on t.invoice=i.id group by i.id,a.patient having i.patient<>a.patient or coalesce(sum(case when t.kind='refund' then -t.amount else t.amount end),0) not between 0 and i.agreed-i.discount`,
  );
  if (invalid.length) throw Error("Ledger mismatch");
  return counts;
}
export async function recover(file: string, destination?: string) {
  const data = unpack(readFileSync(file));
  if (destination) mkdirSync(destination, { mode: 0o700 });
  const db = new PGlite(destination ?? "memory://", {
    loadDataDir: new Blob([new Uint8Array(data)]),
  });
  try {
    await db.waitReady;
    await db.exec("delete from sessions");
    const counts = await verify(db);
    return counts;
  } finally {
    await db.close();
  }
}
export async function archive(db: PGlite) {
  const dir = folder(),
    name = randomUUID() + ".mab",
    file = join(dir, name),
    temp = file + ".partial";
  const { data, source } = await exclusive(db, async () => ({
    source: await verify(db),
    data: Buffer.from(await (await db.dumpDataDir("gzip")).arrayBuffer()),
  }));
  const payload = pack(data);
  writeFileSync(temp, payload, { mode: 0o600, flag: "wx", flush: true });
  try {
    const counts = await recover(temp);
    if (JSON.stringify(source) !== JSON.stringify(counts))
      throw Error("Snapshot counts differ");
    linkSync(temp, file);
    return { name, counts, bytes: payload.length };
  } finally {
    unlinkSync(temp);
  }
}
export function recovery(
  db: PGlite | undefined,
  run: <T>(fn: (q: Query) => Promise<T>) => Promise<T>,
) {
  const enabled = !!db && !!process.env.BACKUP_DIR && !!process.env.BACKUP_KEY;
  if (enabled) {
    key();
    folder();
    if (
      process.argv.includes("--test-db") &&
      !/^[a-f0-9]{64}$/i.test(process.env.CONSENT_KEY || "")
    )
      throw Error("Test backups require a persistent consent key");
  }
  let busy = false;
  const job = async (actor: number | null) => {
    if (!enabled || !db || busy) return false;
    busy = true;
    try {
      const [row] = await run((q) =>
        q(
          "insert into recovery_runs(actor,state) values($1,'running') returning id",
          [actor],
        ),
      );
      try {
        const result = await archive(db);
        await run((q) =>
          q(
            "update recovery_runs set finished=now(),state='verified',archive=$1,counts=$2::jsonb,bytes=$3 where id=$4",
            [result.name, JSON.stringify(result.counts), result.bytes, row.id],
          ),
        );
        return true;
      } catch {
        await run((q) =>
          q(
            "update recovery_runs set finished=now(),state='failed' where id=$1",
            [row.id],
          ),
        );
        return false;
      }
    } finally {
      busy = false;
    }
  };
  async function start() {
    if (!db) return;
    await run((q) =>
      q(
        "update recovery_runs set finished=now(),state='interrupted' where state='running'",
      ),
    );
    if (!enabled) return;
    const tick = async () => {
      const [r] = await run((q) =>
        q(
          "select not exists(select 1 from recovery_runs where started>now()-interval '24 hours' and state='verified') due",
        ),
      );
      if (r.due) await job(null);
    };
    const attempt = () =>
      tick().catch(() => console.error("Backup monitoring failed"));
    setInterval(attempt, 3600000).unref();
    void attempt();
  }
  async function status(q: Query) {
    const rows = await q(
      `select archive,r.id,state,counts,bytes,actor is null automatic,to_char(started at time zone 'Asia/Dubai','YYYY-MM-DD HH24:MI:SS') stamp,round(extract(epoch from finished-started),1)::text seconds,started<now()-interval '25 hours' overdue from recovery_runs r order by id desc limit 20`,
    );
    for (const row of rows) {
      if (
        enabled &&
        row.state === "verified" &&
        (!/^[a-f0-9-]+\.mab$/.test(row.archive) ||
          !existsSync(join(process.env.BACKUP_DIR!, row.archive)))
      )
        row.state = "missing";
      delete row.archive;
    }
    return { enabled, rows, busy };
  }
  return { start, status, job, enabled };
}
