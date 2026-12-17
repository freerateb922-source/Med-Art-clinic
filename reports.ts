import type { Query } from "./db.js";
import { fileNumber } from "./registration.js";
import { titles, type Sheet, type Row } from "./report-fields.js";
import { workbook } from "./workbook.js";
import { labels } from "./labels.js";
const date = (d: any) =>
  typeof d === "string" &&
  /^20\d\d-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) &&
  new Date(d).toISOString().startsWith(d);
const fmt = (s: string) =>
  `to_char(${s} at time zone 'Asia/Dubai','YYYY-MM-DD HH24:MI')`;
const statuses = [
  "booked",
  "confirmed",
  "arrived",
  "progress",
  "completed",
  "cancelled",
  "absent",
];
const directory = ["patients", "newPatients"];
const financial = ["invoices", "balances", "payments", "methods", "revenue"];
const metrics =
  "count attended complete missed cancel follow visits procedures";
const amounts = "bookedValue billed received refunded net outstanding";
export async function reports(
  q: Query,
  u: { id: number; rights: string[] },
  path: string,
  b: any,
  audit: (s: string) => Promise<any>,
): Promise<[number, unknown]> {
  const has = (r: string) => u.rights.includes(r);
  const deny = async (): Promise<[number, null]> => {
    await audit("reports denied");
    return [403, null];
  };
  const bad: [number, null] = [400, null];
  const ops = has("patient.view"),
    fin = has("finance.view"),
    exp = path === "export";
  if (!has("report.view") || (!ops && !fin) || (exp && !has("report.export")))
    return deny();
  const allowed = Object.keys(titles).filter(
    (k) =>
      k === "summary" || k === "all" || (financial.includes(k) ? fin : ops),
  );
  if (path === "options")
    return [
      200,
      {
        allowed,
        doctors: await q("select id,name from doctors order by name"),
        services: await q("select id,name from services order by name"),
        methods: fin
          ? await q("select id,en,ar from payment_methods order by id")
          : [],
        today: (
          await q(
            "select to_char(now() at time zone 'Asia/Dubai','YYYY-MM-DD') today",
          )
        )[0].today,
      },
    ];
  if (!["preview", "export"].includes(path) || !b) return bad;
  const {
    from,
    to,
    report,
    doctor = 0,
    service = 0,
    method = 0,
    patient = 0,
    status = "",
    state = "",
    columns = [],
  } = b;
  if (!allowed.includes(report) || (!fin && (state || method))) return deny();
  if (
    !date(from) ||
    !date(to) ||
    from > to ||
    Date.parse(to) - Date.parse(from) > 365 * 86400000 ||
    ![doctor, service, method, patient].every(
      (x) => Number.isInteger(x) && x >= 0 && x < 2147483648,
    ) ||
    !["", ...statuses].includes(status) ||
    !["", "Paid", "Partial", "Unpaid"].includes(state) ||
    !Array.isArray(columns) ||
    columns.length > 50 ||
    new Set(columns).size !== columns.length
  )
    return bad;
  if (
    patient &&
    ![
      "visits",
      "returning",
      "procedures",
      "payments",
      "invoices",
      "balances",
      "appointments",
    ].includes(report)
  )
    return bad;
  if (method && !["payments", "methods"].includes(report)) return bad;
  const inRange = (d: string) =>
    d && d.slice(0, 10) >= from && d.slice(0, 10) <= to;
  const sheets: Sheet[] = [];
  const add = (key: string, cols: string, rows: Row[]) => {
    if (!allowed.includes(key) || !(report === "all" || report === key)) return;
    const names = cols.trim().split(/ +/);
    sheets.push({
      key,
      columns: names,
      rows: rows.map((r) =>
        Object.fromEntries(names.map((k) => [k, r[k] ?? ""])),
      ),
    });
  };
  const contact = has("report.contacts") && ops;
  const dir = directory.includes(report);
  if (dir && (doctor || service || status || state)) return bad;
  if (
    ops &&
    (dir || report === "all") &&
    !(doctor || service || status || state)
  ) {
    const patients = await q(
      `select id,name,${contact ? "mobile," : ""}${fmt("registered")} registered from patients ${report === "newPatients" ? "where registered >= $1::date at time zone 'Asia/Dubai' and registered < ($2::date+1) at time zone 'Asia/Dubai'" : ""} order by id limit 10001`,
      report === "newPatients" ? [from, to] : [],
    );
    if (patients.length > 10000) return [413, null];
    const people = patients.map((p) => ({ ...p, patient: fileNumber(p.id) }));
    const cols = "patient name registered" + (contact ? " mobile" : "");
    if (report === "patients") add("patients", cols, people);
    else
      add(
        "newPatients",
        cols,
        people.filter((x) => inRange(x.registered)),
      );
  }
  if (!dir) {
    const range = (s: string) =>
      `(${s} >= $1::date at time zone 'Asia/Dubai' and ${s}<($2::date+1) at time zone 'Asia/Dubai')`;
    const rows = await q(
      `select a.id,a.patient pid,a.doctor did,a.service sid,a.status,a.followup,p.name,${fmt("a.starts")} scheduled,
 coalesce(v.doctor_name,d.name) doctor,coalesce(v.service_name,s.name) service,v.id vid,${fmt("v.created")} checked,
 exists(select 1 from visits vv join appointments aa on aa.id=vv.appointment where aa.patient=a.patient and (vv.created,vv.id)<(v.created,v.id)) returning_visit,
 ${ops ? `(select json_agg(json_build_object('id',r.id,'start',${fmt("r.started")},'finish',${fmt("r.finished")})) from procedures r where r.visit=v.id) procedures` : "null procedures"}
 ${
   fin
     ? `,a.booked_fils::text booked,i.id iid,i.agreed::text,i.discount::text,${fmt("i.issued")} issued,
 (select json_agg(json_build_object('id',t.id,'kind',t.kind,'amount',t.amount::text,'mid',m.id,'method',m.en,'employee',e.name,'original',t.original,'posted',${fmt("t.posted")}) order by t.id)
 from transactions t join payment_methods m on m.id=t.method join accounts c on c.id=t.actor join employees e on e.id=c.employee where t.invoice=i.id and t.posted<($2::date+1) at time zone 'Asia/Dubai') entries`
     : ""
 }
 from appointments a join patients p on p.id=a.patient join doctors d on d.id=a.doctor join services s on s.id=a.service
 left join visits v on v.appointment=a.id ${fin ? "left join invoices i on i.visit=v.id" : ""}
 where ($6::int=0 or a.patient=$6) and ($3::int=0 or a.doctor=$3) and ($4::int=0 or a.service=$4) and ($5::text='' or a.status=$5) and
 (${range("a.starts")} or ${range("v.created")} or exists(select 1 from procedures r where r.visit=v.id and ${range("r.started")})
 ${fin ? `or i.issued<($2::date+1) at time zone 'Asia/Dubai'` : ""}) order by a.starts,a.id limit 10001`,
      [from, to, doctor, service, status, patient],
    );
    if (rows.length > 10000) return [413, null];
    const apps: Row[] = [],
      visits: Row[] = [],
      returns: Row[] = [],
      procedures: Row[] = [],
      bills: Row[] = [],
      payments: Row[] = [],
      balances: Row[] = [];
    const doctors = new Map<number, Row>(),
      services = new Map<number, Row>(),
      methods = new Map<number, Row>();
    const zero = () =>
      Object.fromEntries(
        (metrics + " " + amounts).split(" ").map((k) => [k, 0]),
      );
    const summary: Row = { period: from + " – " + to, ...zero() };
    for (const a of rows) {
      const tx = a.entries || [];
      const paid = tx.reduce(
        (n: number, x: any) =>
          n + (x.kind === "refund" ? -1 : 1) * Number(x.amount),
        0,
      );
      const billed = Number(a.agreed) - Number(a.discount),
        outstanding = billed - paid;
      const paymentState =
        outstanding === 0 ? "Paid" : paid ? "Partial" : "Unpaid";
      const issued = a.iid && a.issued.slice(0, 10) <= to;
      if (state && (!issued || state !== paymentState)) continue;
      const r: Row = {
        appointment: "A-" + a.id,
        patient: fileNumber(a.pid),
        name: a.name,
        doctor: a.doctor,
        service: a.service,
        date: a.scheduled,
        status: labels[a.status].split("|")[0],
        type: a.followup ? "Follow-up" : "Standard",
        visit: a.vid ? "V-" + a.vid : "",
        checkin: a.checked,
        invoice: issued ? "INV-" + a.iid : "",
        issued: a.issued,
        gross: Number(a.agreed),
        discount: Number(a.discount),
        billed,
        paid,
        outstanding,
        paymentState,
        bookedValue: ["absent", "cancelled"].includes(a.status)
          ? 0
          : Number(a.booked),
      };
      const inc = (k: string, n = 1) => {
        if (!doctors.has(a.did))
          doctors.set(a.did, { doctor: a.doctor + " · #" + a.did, ...zero() });
        if (!services.has(a.sid))
          services.set(a.sid, {
            service: a.service + " · #" + a.sid,
            ...zero(),
          });
        for (const x of [summary, doctors.get(a.did)!, services.get(a.sid)!])
          x[k] = Number(x[k]) + n;
      };
      if (inRange(a.scheduled)) {
        apps.push(r);
        inc("count");
        if (a.vid) inc("attended");
        if (a.status === "completed") inc("complete");
        if (a.status === "cancelled") inc("cancel");
        if (a.status === "absent") inc("missed");
        if (a.followup) inc("follow");
        if (fin) inc("bookedValue", Number(r.bookedValue));
      }
      if (inRange(a.checked)) {
        visits.push(r);
        inc("visits");
        if (a.returning_visit) returns.push(r);
      }
      for (const p of a.procedures || [])
        if (inRange(p.start)) {
          procedures.push({
            ...r,
            procedure: "PR-" + p.id,
            start: p.start,
            finish: p.finish,
          });
          inc("procedures");
        }
      if (!issued) continue;
      if (inRange(a.issued)) {
        bills.push(r);
        inc("billed", billed);
      }
      if (outstanding > 0) {
        balances.push(r);
        inc("outstanding", outstanding);
      }
      for (const x of tx) {
        if (!inRange(x.posted) || (method && method !== x.mid)) continue;
        const received = x.kind === "refund" ? 0 : Number(x.amount),
          refunded = x.kind === "refund" ? Number(x.amount) : 0,
          net = received - refunded;
        payments.push({
          ...r,
          transaction: "TX-" + x.id,
          original: x.original ? "TX-" + x.original : "",
          type: x.kind,
          posted: x.posted,
          method: x.method,
          employee: x.employee,
          received,
          refunded,
          net,
        });
        if (!methods.has(x.mid))
          methods.set(x.mid, {
            method: x.method,
            txCount: 0,
            received: 0,
            refunded: 0,
            net: 0,
          });
        const m = methods.get(x.mid)!;
        m.txCount = Number(m.txCount) + 1;
        for (const [k, n] of Object.entries({ received, refunded, net })) {
          inc(k, n);
          m[k] = Number(m[k]) + n;
        }
      }
    }
    const dims = "appointment patient name doctor service";
    const appCols = dims + " date status type" + (fin ? " bookedValue" : "");
    const stats = (ops ? metrics : "") + (fin ? " " + amounts : "");
    add("summary", "period " + stats, [summary]);
    add("appointments", appCols, apps);
    add(
      "attendance",
      appCols,
      apps.filter((x) => x.visit),
    );
    for (const s of ["cancelled", "absent"])
      add(
        s,
        appCols,
        apps.filter((x) => x.status === labels[s].split("|")[0]),
      );
    add(
      "followup",
      appCols,
      apps.filter((x) => x.type === "Follow-up"),
    );
    for (const k of ["visits", "returning"])
      add(
        k,
        "visit " + dims + " checkin status type",
        k === "visits" ? visits : returns,
      );
    add("procedures", "procedure visit " + dims + " start finish", procedures);
    add("doctors", "doctor " + stats, [...doctors.values()]);
    add("services", "service " + stats, [...services.values()]);
    add("revenue", "period " + amounts, [summary]);
    for (const k of ["invoices", "balances"])
      add(
        k,
        "invoice visit " +
          dims +
          " issued gross discount billed paid outstanding paymentState",
        k === "invoices" ? bills : balances,
      );
    add(
      "payments",
      "transaction invoice visit " +
        dims +
        " posted type method received refunded net original employee",
      payments,
    );
    add("methods", "method txCount received refunded net", [
      ...methods.values(),
    ]);
  }
  if (report === "all")
    sheets.sort(
      (a, b) => Number(b.key === "summary") - Number(a.key === "summary"),
    );
  const count = sheets.reduce((n, s) => n + s.rows.length, 0);
  if (count > 25000) return [413, null];
  if (!exp) {
    await audit("report " + report);
    return [200, sheets];
  }
  if (columns.length) {
    if (report === "all" || columns.some((k) => !sheets[0].columns.includes(k)))
      return bad;
    sheets[0].columns = sheets[0].columns.filter((k) => columns.includes(k));
  }
  const [clinic] = await q(
    `select config,logo_png,${fmt("now()")} stamp from clinic_settings`,
  );
  const period =
    report === "patients" ? "All registrations" : from + " – " + to;
  const bytes = await workbook(
    sheets,
    period,
    clinic.stamp,
    clinic.config.nameEn || "Med Art Clinic",
    clinic.logo_png ? Buffer.from(clinic.logo_png) : undefined,
  );
  await q(
    "insert into export_logs(actor,report,filters,rows_count) values($1,$2,$3::jsonb,$4)",
    [
      u.id,
      report,
      JSON.stringify({
        from,
        to,
        doctor,
        service,
        method,
        patient,
        status,
        state,
        columns,
      }),
      count,
    ],
  );
  await audit("xlsx " + report + " · " + count);
  return [200, { bytes }];
}
