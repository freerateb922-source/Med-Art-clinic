import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import pg from "pg";
const folder = process.env.MA_TEST_DIR;
assert.match(folder, /^\/tmp\/medart-pg\.[A-Za-z0-9]{8}$/);
assert.ok(!process.env.DATABASE_URL);
const host = "127.0.0.1",
  port = Number(process.env.MA_TEST_PORT);
const password = readFileSync(folder + "/pw", "utf8").trim();
const bootstrap = new pg.Client({
  host,
  port,
  password,
  user: "ma_test",
  database: "postgres",
});
await bootstrap.connect();
const query = async (sql, params) => (await bootstrap.query(sql, params)).rows;
const [version] = await query(
  "select current_setting('server_version') version,current_setting('data_directory') dir,current_setting('listen_addresses') tcp",
);
assert.equal(version.dir, folder + "/data");
assert.equal(version.tcp, host);
console.log("PostgreSQL", version.version, "loopback with SCRAM");
const ownerKey = randomBytes(32).toString("hex");
await query("create role ma_owner login password '" + ownerKey + "'");
const appKey = randomBytes(32).toString("hex");
await query("create role ma_runtime login password '" + appKey + "'");
await query("create database clinic_test owner ma_owner");
await query("alter role ma_runtime set statement_timeout='10s'");
await bootstrap.end();
const uri = (user, secret = ownerKey) =>
  "postgresql://" + user + ":" + secret + "@127.0.0.1:" + port + "/clinic_test";
process.env.DATABASE_URL = uri("ma_owner");
process.env.DOCUMENT_INDEX_KEY = randomBytes(32).toString("hex");
process.argv.push("--migrate");
const { database, board, checkIn } = await import("../dist/db.js");
const { schedule } = await import("../dist/schedule.js");
const { finance } = await import("../dist/finance.js");
const { patients } = await import("../dist/patients.js");
const { reports } = await import("../dist/reports.js");
const [owner] = await Promise.all([database(false), database(false)]);
console.log("Parallel migrations complete");
const n = 8;
const actors = await owner(async (q) => {
  assert.equal((await q("select * from migrations")).length, 10);
  assert.equal((await q("select * from patients")).length, 0);
  for (const file of [
    "demo.sql",
    "demo-schedule.sql",
    "demo-catalog.sql",
    "demo-finance.sql",
  ])
    await q(readFileSync(file, "utf8"));
  const staff = [];
  for (let i = 0; i < n; i++) {
    const [e] = await q("insert into employees(name) values($1) returning id", [
      "Synthetic " + i,
    ]);
    const [a] = await q(
      "insert into accounts(employee,subject) values($1,$2) returning id",
      [e.id, "test-" + i],
    );
    await q(
      "insert into memberships values ($1,'Receptionist'),($1,'Accountant'),($1,'Demo finance lead')",
      [a.id],
    );
    staff.push(a.id);
  }
  await q("grant usage on schema public to ma_runtime");
  await q("grant select on all tables in schema public to ma_runtime");
  await q("grant usage on all sequences in schema public to ma_runtime");
  await q(
    "grant insert on audit,history,appointments,patients,visits,patient_documents_index,invoices,transactions to ma_runtime",
  );
  await q(
    "grant update on appointments,patients,visits,doctors,registration_rules,catalog_state,payment_methods,invoices to ma_runtime",
  );
  return staff;
});
process.argv.pop();
process.env.DATABASE_URL = uri("ma_runtime", appKey);
const run = await database(false);
await assert.rejects(
  run((q) => q("create table forbidden(n int)")),
  (e) => e.code === "42501",
);
const sessions = new Set();
const times = [];
async function work(i, fn) {
  const t = performance.now();
  const out = await run(async (q) => {
    const [u] = await q(
      "select $1::int id,pg_backend_pid() pid,array(select permission from effective_permissions where id=$1) rights",
      [actors[i]],
    );
    sessions.add(u.pid);
    return fn(q, u, (event) =>
      q("insert into audit(actor,event) values($1,$2)", [u.id, event]),
    );
  });
  times.push(performance.now() - t);
  return out;
}
async function race(name, fn, registration = false) {
  const pids = new Set();
  let release;
  const go = new Promise((r) => (release = r));
  const timeout = setTimeout(release, 5000);
  const result = await Promise.all(
    Array.from({ length: n }, (_, i) =>
      work(i, async (q, u, audit) => {
        pids.add(u.pid);
        if (pids.size === n) release();
        await go;
        return fn(q, u, audit, i);
      }),
    ),
  );
  clearTimeout(timeout);
  assert.equal(pids.size, n);
  if (registration)
    assert.equal(
      result.filter(([code, x]) => code === 200 && x.blocked).length,
      n - 1,
    );
  else
    assert.equal(
      result.filter(([code]) => code === 409).length,
      n - 1,
      JSON.stringify(result),
    );
  const wins = result.filter(([code, x]) => code === 200 && !x.blocked);
  assert.equal(wins.length, 1);
  console.log(name, "1 accepted, 7 conflicts or duplicate warnings");
  return wins[0][1];
}
const [clock] = await run((q) =>
  q(
    "select (now() at time zone 'Asia/Dubai')::date::text today,((now() at time zone 'Asia/Dubai')::date+2)::text as day",
  ),
);
await race(
  "Register",
  (q, u, audit) =>
    patients(
      q,
      u,
      "POST /patients/register",
      {
        fields: {
          first: "Test",
          last: "Concurrency",
          mobile: "0501234567",
          dob: "1994-02-08",
          document: "QA12345",
        },
      },
      audit,
    ),
  true,
);
const booking = {
  day: clock.day,
  start: 600,
  doctor: 1,
  service: 1,
  minutes: 30,
  followup: false,
};
const booked = await race("Doctor overlap", (q, u, audit, i) =>
  schedule(q, u, "/schedule/save", { ...booking, patient: i + 1 }, audit),
);
await race("Patient overlap", (q, u, audit, i) =>
  schedule(
    q,
    u,
    "/schedule/save",
    { ...booking, start: 660, patient: 14, doctor: 1 + (i % 3) },
    audit,
  ),
);
const [{ patient: target }] = await run((q) =>
  q("select patient from appointments where id=$1", [booked.id]),
);
await race("Reschedule", (q, u, audit, i) =>
  schedule(
    q,
    u,
    "/schedule/save",
    {
      ...booking,
      id: booked.id,
      patient: target,
      revision: 0,
      start: 720 + i * 10,
    },
    audit,
  ),
);
await race("Arrival", (q, u, audit) => checkIn(q, u.id, 7, 0, audit));
const [key] = await run((q) =>
  q("select id visit,7 patient from visits where appointment=7"),
);
const invoice = await race("Invoice", (q, u, audit) =>
  finance(
    q,
    u,
    "invoice",
    { ...key, agreed: "324.99", discount: "24.99" },
    audit,
  ),
);
const pay = {
  ...key,
  invoice: invoice.id,
  method: 1,
  amount: "199.99",
  revision: 0,
};
const payment = await race("Payment", (q, u, audit) =>
  finance(q, u, "payment", pay, audit),
);
await race("Refund", (q, u, audit) =>
  finance(
    q,
    u,
    "refund",
    { ...pay, revision: 1, original: payment.id, amount: "0.01" },
    audit,
  ),
);
const baseline = await run((q) => board(q));
assert.equal(baseline.patients.length, 17);
assert.equal(
  baseline.appointments.filter((x) => x.id === 7 && x.status === "arrived")
    .length,
  1,
);
await assert.rejects(
  run(async (q) => {
    await q("insert into audit(event) values('rollback test')");
    await q("select 1/0");
  }),
  (e) => e.code === "22012",
);
const load = performance.now();
await Promise.all(
  actors.map(async (_, i) => {
    for (let j = 0; j < 125; j++) {
      const [status] = await work(i, (q, u, audit) =>
        j % 5 === 0
          ? schedule(
              q,
              u,
              "/schedule/save",
              {
                ...booking,
                day: new Date(Date.parse(clock.day) + (1 + j / 5) * 86400000)
                  .toISOString()
                  .slice(0, 10),
                patient: i + 1,
                start: 540 + i * 30,
              },
              audit,
            )
          : j % 5 === 1
            ? reports(
                q,
                u,
                "preview",
                { report: "summary", from: clock.today, to: clock.today },
                audit,
              )
            : j % 5 === 2
              ? finance(q, u, "list", {}, audit)
              : board(q).then((b) => [b.patients.length === 17 ? 200 : 500]),
      );
      assert.equal(status, 200);
    }
  }),
);
const elapsed = performance.now() - load;
const totals = await run((q) =>
  q(
    `select (select count(*)::int from appointments) appointments,(select count(*)::int from history where appointment=7 and status='arrived') arrivals,(select count(*)::int from visits where appointment=7) visits,(select count(*)::int from invoices) invoices,(select count(*)::int from transactions) transactions,(select sum(case when kind='refund' then -amount else amount end)::int from transactions) net,(select count(*)::int from audit where event='rollback test') leaked,(select count(distinct actor)::int from audit where actor=any($1::int[])) employees`,
    [actors],
  ),
);
assert.deepEqual(totals[0], {
  appointments: 216,
  arrivals: 1,
  visits: 1,
  invoices: 1,
  transactions: 2,
  net: 19998,
  leaked: 0,
  employees: 8,
});
const [code, sheets] = await work(0, (q, u, audit) =>
  reports(
    q,
    u,
    "preview",
    { report: "summary", from: clock.today, to: clock.today },
    audit,
  ),
);
assert.equal(code, 200);
const { net, outstanding } = sheets[0].rows[0];
assert.equal(net, 19998);
assert.equal(outstanding, 10002);
const sorted = times.slice(64, 1064).sort((a, b) => a - b);
assert.equal(sorted.length, 1000);
console.log(
  JSON.stringify({
    connections: sessions.size,
    operations: sorted.length,
    elapsedMs: Math.round(elapsed),
    p50: sorted[499].toFixed(2),
    p95: sorted[949].toFixed(2),
    ...totals[0],
    outstanding,
  }),
);
