import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export type Query = (sql: string, args?: unknown[]) => Promise<any[]>;
type Run = <T>(fn: (q: Query) => Promise<T>) => Promise<T>;
export async function database(demo: boolean, capture?: (db: PGlite) => void) {
  let run: Run;
  if (demo) {
    const db = new PGlite(
      process.argv.includes("--test-db") ? "memory://" : ".data-demo",
    );
    capture?.(db);
    if (process.env.BACKUP_DIR || process.env.BACKUP_KEY) {
      const { archive } = await import("./recovery.js");
      const previous = (
        await db.query("select to_regclass('public.migrations') as present")
      ).rows[0] as { present: string | null };
      if (previous.present) {
        const applied = (
          await db.query<{ name: string }>("select name from migrations")
        ).rows.map((r) => r.name);
        if (
          applied.includes("009.sql") &&
          readdirSync("migrations").some(
            (f) => f.endsWith(".sql") && !applied.includes(f),
          )
        )
          await archive(db);
      }
    }
    run = (fn) =>
      exclusive(db, () =>
        db.transaction((tx) =>
          fn(async (sql, args) =>
            args
              ? (await tx.query(sql, args)).rows
              : (await tx.exec(sql)).at(-1)?.rows || [],
          ),
        ),
      );
  } else {
    if (!process.env.DATABASE_URL) throw Error("Missing database");
    const pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      allowExitOnIdle: true,
    });
    run = async (fn) => {
      const c = await pool.connect();
      try {
        await c.query("begin");
        const result = await fn(
          async (sql, args) => (await c.query(sql, args)).rows || [],
        );
        await c.query("commit");
        return result;
      } catch (e) {
        await c.query("rollback");
        throw e;
      } finally {
        c.release();
      }
    };
  }
  await run(async (q) => {
    if (!demo) await q("select pg_advisory_xact_lock(136441, 11)");
    if (demo || process.argv.includes("--migrate"))
      await q(
        "create table if not exists migrations(name text primary key,digest text not null)",
      );
    for (const f of readdirSync("migrations")
      .filter((f) => f.endsWith(".sql"))
      .sort()) {
      const sql = readFileSync("migrations/" + f, "utf8");
      const [prior] = await q("select digest from migrations where name=$1", [
        f,
      ]);
      if (prior) {
        if (prior.digest !== hash(sql)) throw Error("Migration changed");
        continue;
      }
      if (!demo && !process.argv.includes("--migrate"))
        throw Error("Migration approval required");
      await q(sql);
      await q("insert into migrations values($1,$2)", [f, hash(sql)]);
      if (demo && f === "001.sql") await q(readFileSync("demo.sql", "utf8"));
      if (demo && f === "004.sql")
        await q(readFileSync("demo-schedule.sql", "utf8"));
      if (demo && f === "005.sql")
        await q(readFileSync("demo-catalog.sql", "utf8"));
      if (demo && f === "008.sql")
        await q(readFileSync("demo-report.sql", "utf8"));
      if (demo && f === "007.sql")
        await q(readFileSync("demo-finance.sql", "utf8"));
      if (demo && f === "006.sql")
        await q(readFileSync("demo-consent.sql", "utf8"));
    }
  });
  return run;
}
export async function board(q: Query) {
  const [clock] = await q(
    "select to_char(now() at time zone 'Asia/Dubai','YYYY-MM-DD') as today",
  );
  const patients = await q(
    "select id,name,mobile,arabic from patients order by id desc",
  );
  const appointments = await q(
    `select a.id,a.revision,a.patient,p.name,coalesce(v.doctor_name,d.name) doctor,coalesce(v.service_name,s.name) service,a.minutes,a.status,a.followup,to_char(a.starts at time zone 'Asia/Dubai','HH24:MI') as time from appointments a left join visits v on v.appointment=a.id join patients p on p.id=a.patient join doctors d on d.id=a.doctor join services s on s.id=a.service where (a.starts at time zone 'Asia/Dubai')::date=(now() at time zone 'Asia/Dubai')::date order by a.starts`,
  );
  const procedures = await q(
    `select r.id,v.appointment,p.name,v.doctor_name doctor,v.service_name service,a.patient,to_char(r.started at time zone 'Asia/Dubai','HH24:MI') as time,case when r.finished is null then 'progress' else 'completed' end status from procedures r join visits v on v.id=r.visit join appointments a on a.id=v.appointment join patients p on p.id=a.patient join doctors d on d.id=a.doctor join services s on s.id=a.service where r.finished is null or (r.finished at time zone 'Asia/Dubai')::date=(now() at time zone 'Asia/Dubai')::date order by r.started`,
  );
  return { today: clock.today, patients, appointments, procedures };
}

export async function createVisit(q: Query, a: { id: number }) {
  await q(
    "insert into visits(appointment,doctor_name,service_name,price_fils) select a.id,d.name,s.name,coalesce(a.booked_fils,s.price_fils) from appointments a join doctors d on d.id=a.doctor join services s on s.id=a.service where a.id=$1",
    [a.id],
  );
}

// A physical snapshot and a live transaction cannot use the same demo instance concurrently.
const queues = new WeakMap<PGlite, Promise<void>>();
export function exclusive<T>(db: PGlite, fn: () => Promise<T>): Promise<T> {
  const prior = queues.get(db) || Promise.resolve();
  const next = prior.then(fn);
  queues.set(
    db,
    next.then(
      () => {},
      () => {},
    ),
  );
  return next;
}

export async function checkIn(
  q: Query,
  actor: number,
  id: number,
  revision: number,
  audit: (s: string) => Promise<unknown>,
): Promise<[number, unknown]> {
  if (
    !Number.isInteger(revision) ||
    revision < 0 ||
    revision > 2147483647 ||
    id < 1 ||
    id > 2147483647
  )
    return [400, null];
  const [a] = await q(
    "update appointments set status='arrived',revision=revision+1 where id=$1 and revision=$2 and status in ('booked','confirmed') and (starts at time zone 'Asia/Dubai')::date=(now() at time zone 'Asia/Dubai')::date returning id",
    [id, revision],
  );
  if (!a) return [409, null];
  await q(
    "insert into history(appointment,status,actor) values($1,'arrived',$2)",
    [a.id, actor],
  );
  await createVisit(q, a);
  await audit("checkin #" + a.id);
  return [200, true];
}
