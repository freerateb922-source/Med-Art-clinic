import type { Query } from "./db.js";
const money = (s: any) =>
  typeof s === "string" && /^[0-9]{1,8}(\.[0-9]{1,2})?$/.test(s)
    ? Number(s.split(".")[0]) * 100 +
      Number((s.split(".")[1] || "").padEnd(2, "0"))
    : -1;
const valid = (x: any) => Number.isInteger(x) && x > 0 && x <= 2147483647;
const stamp = (x: string) =>
  `to_char(${x} at time zone 'Asia/Dubai','YYYY-MM-DD HH24:MI')`;
const base = `select v.id visit,a.patient,coalesce(i.name,p.name) name,coalesce(i.doctor,v.doctor_name) doctor,coalesce(i.service,v.service_name) service,${stamp("a.starts")} stamp,v.price_fils::text price,i.id invoice,i.agreed::text agreed,i.discount::text discount,${stamp("i.issued")} issued,e.name employee from visits v join appointments a on a.id=v.appointment join patients p on p.id=a.patient left join invoices i on i.visit=v.id left join accounts c on c.id=i.actor left join employees e on e.id=c.employee`;
export async function finance(
  q: Query,
  u: { id: number; rights: string[] },
  path: string,
  b: any,
  audit: (s: string) => Promise<any>,
): Promise<[number, unknown]> {
  const has = (p: string) => u.rights.includes("finance." + p);
  const denied = async (): Promise<[number, null]> => {
    await audit("finance denied");
    return [403, null];
  };
  const bad: [number, null] = [400, null],
    stale: [number, null] = [409, null];
  if (!has("view")) return denied();
  if (!b) return bad;
  if (path === "list") {
    await audit("finance list");
    return [
      200,
      {
        rows: await q(base + " order by a.starts desc,v.id desc"),
        methods: await q("select * from payment_methods order by id"),
        entries: await q(
          `select t.id,t.invoice,t.kind,t.amount::text,t.method,t.original,${stamp("t.posted")} stamp,e.name employee from transactions t join accounts a on a.id=t.actor join employees e on e.id=a.employee order by t.id desc`,
        ),
      },
    ];
  }
  if (path === "method") {
    if (!has("methods")) return denied();
    if (valid(b.id) && typeof b.active === "boolean") {
      if (
        !(
          await q(
            "update payment_methods set active=$1 where id=$2 returning id",
            [b.active, b.id],
          )
        ).length
      )
        return bad;
    } else {
      if (
        ![b.en, b.ar].every(
          (x) =>
            typeof x === "string" &&
            x.trim() &&
            x.length <= 40 &&
            !/\d/.test(x),
        )
      )
        return bad;
      if (
        !(
          await q(
            "insert into payment_methods(en,ar) values($1,$2) on conflict do nothing returning id",
            [b.en.trim(), b.ar.trim()],
          )
        ).length
      )
        return stale;
    }
    await audit("finance methods");
    return [200, true];
  }
  if (!valid(b.visit) || !valid(b.patient)) return bad;
  const [row] = await q(
    base + " where v.id=$1 and a.patient=$2 for update of v",
    [b.visit, b.patient],
  );
  if (!row) return bad;
  if (path === "invoice") {
    if (!has("invoice")) return denied();
    const a = money(b.agreed),
      d = money(b.discount);
    if (d < 0 || a < d) return bad;
    const [r] = await q(
      "insert into invoices(visit,patient,name,doctor,service,agreed,discount,actor) values($1,$2,$3,$4,$5,$6,$7,$8) on conflict do nothing returning id",
      [row.visit, row.patient, row.name, row.doctor, row.service, a, d, u.id],
    );
    if (!r) return stale;
    await audit("invoice #" + r.id);
    return [200, r];
  }
  if (!row.invoice || row.invoice !== b.invoice) return stale;
  if (path === "print") {
    if (!has("print")) return denied();
    if (
      b.transaction != null &&
      (!valid(b.transaction) ||
        !(
          await q("select id from transactions where id=$1 and invoice=$2", [
            b.transaction,
            row.invoice,
          ])
        ).length)
    )
      return bad;
    await audit(
      "print invoice #" +
        row.invoice +
        (b.transaction ? " transaction #" + b.transaction : ""),
    );
    return [200, true];
  }
  if (!["payment", "deposit", "refund"].includes(path)) return bad;
  if (!has(path === "refund" ? "refund" : "collect")) return denied();
  const amount = money(b.amount);
  if (amount <= 0) return bad;
  await q("select id from invoices where id=$1 for update", [row.invoice]);
  const items = await q("select * from transactions where invoice=$1", [
    row.invoice,
  ]);
  if (b.revision !== items.length) return stale;
  let method = b.method;
  if (path === "refund") {
    const original = items.find(
      (x) => x.id === b.original && x.kind !== "refund",
    );
    if (
      !original ||
      amount >
        Number(original.amount) -
          items
            .filter((x) => x.original === original.id)
            .reduce((n, x) => n + Number(x.amount), 0)
    )
      return bad;
    method = original.method;
  } else {
    if (
      !valid(method) ||
      !(
        await q(
          "select id from payment_methods where id=$1 and active for share",
          [method],
        )
      ).length
    )
      return bad;
    if (
      amount >
      Number(row.agreed) -
        Number(row.discount) -
        items.reduce(
          (n, x) => n + (x.kind === "refund" ? -1 : 1) * Number(x.amount),
          0,
        )
    )
      return bad;
  }
  const [posted] = await q(
    "insert into transactions(invoice,kind,amount,method,original,actor) values($1,$2,$3,$4,$5,$6) returning id",
    [
      row.invoice,
      path,
      amount,
      method,
      path === "refund" ? b.original : null,
      u.id,
    ],
  );
  await audit(path + " #" + posted.id);
  return [200, posted];
}
