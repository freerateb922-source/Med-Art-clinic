import sharp from "sharp";
import { validDay } from "./calendar.js";
import type { Query } from "./db.js";
const id = (n: unknown) =>
  Number.isInteger(n) && Number(n) > 0 && Number(n) <= 2147483647;
const clean = (v: unknown) =>
  typeof v === "string" ? v.normalize("NFKC").trim().replace(/\s+/g, " ") : "";
export async function catalog(
  q: Query,
  u: { id: number; rights: string[] },
  path: string,
  b: any,
  audit: (s: string) => Promise<any>,
): Promise<[number, unknown]> {
  const has = (p: string) => u.rights.includes(p);
  const deny = async (): Promise<[number, null]> => {
    await audit("denied");
    return [403, null];
  };
  const fail = (reason = "invalidCatalog"): [number, object] => [
    409,
    { reason },
  ];
  if (!has("catalog.manage")) return deny();
  const prices = has("price.manage");
  const [state] = await q(
    "select revision from catalog_state where singleton " +
      (path === "/catalog/list" ? "for share" : "for update"),
  );
  if (path === "/catalog/list") {
    const doctors = await q(
      "select id,name,arabic,active,specialty,encode(portrait,'base64') photo from doctors order by active desc,name",
    );
    const services = await q(
      "select id,name,arabic,description,duration,specialty,category,active" +
        (prices ? ",price_fils::text fils" : "") +
        " from services order by active desc,name",
    );
    const specialties = await q("select * from specialties order by name");
    const categories = await q("select * from categories order by name");
    const eligible = await q("select doctor,service from eligible");
    const shifts = await q("select * from shifts order by weekday");
    const leave = await q(
      "select doctor,to_char(day,'YYYY-MM-DD') as day from days_off where day>=(now() at time zone 'Asia/Dubai')::date order by day",
    );
    const history = prices
      ? await q(
          "select h.service,h.fils::text fils,e.name,to_char(h.at at time zone 'Asia/Dubai','YYYY-MM-DD HH24:MI') as stamp from price_history h left join accounts a on a.id=h.actor left join employees e on e.id=a.employee order by h.id desc",
        )
      : [];
    return [
      200,
      {
        ...state,
        doctors,
        services,
        specialties,
        categories,
        eligible,
        shifts,
        leave,
        history,
      },
    ];
  }
  if (path !== "/catalog/save" || !b) return [400, null];
  if (b.revision !== state.revision) return fail("staleCatalog");
  const { kind, active, specialty, category, duration, links } = b;
  let n = b.id;
  const name = clean(b.name),
    arabic = clean(b.arabic),
    description = clean(b.description);
  if (n !== undefined && !id(n)) return fail();
  const open = "status in ('booked','confirmed','arrived','progress')";
  if (kind === "leave") {
    if (!has("schedule.manage")) return deny();
    if (
      !id(n) ||
      !validDay(b.from) ||
      !validDay(b.to) ||
      b.to < b.from ||
      Date.parse(b.to) - Date.parse(b.from) > 365 * 86400000 ||
      typeof b.restore !== "boolean"
    )
      return fail();
    const args = [n, b.from, b.to];
    if (
      !(
        await q(
          "select id from doctors where id=$1 and active and $2::date>=(now() at time zone 'Asia/Dubai')::date for update",
          args.slice(0, 2),
        )
      ).length
    )
      return fail();
    if (b.restore)
      await q(
        "delete from days_off where doctor=$1 and day between $2 and $3",
        args,
      );
    else {
      if (
        (
          await q(
            "select id from appointments where doctor=$1 and (starts at time zone 'Asia/Dubai')::date between $2 and $3 and " +
              open +
              " limit 1",
            args,
          )
        ).length
      )
        return fail("existing");
      await q(
        "insert into days_off(doctor,day) select $1::int,$2::date+i from generate_series(0,$3::date-$2::date) i on conflict do nothing",
        args,
      );
    }
  } else {
    if (
      !["specialties", "categories", "services", "doctors"].includes(kind) ||
      !name ||
      name.length > 100 ||
      arabic.length > 100 ||
      description.length > 500 ||
      typeof active !== "boolean"
    )
      return fail();
    const [old] = n
      ? await q("select * from " + kind + " where id=$1 for update", [n])
      : [];
    if (n && !old) return fail();
    if (
      (
        await q(
          "select id from " + kind + " where lower(name)=lower($1) and id<>$2",
          [name, n || 0],
        )
      ).length
    )
      return fail("taken");
    if (kind === "specialties" || kind === "categories") {
      if (!arabic) return fail();
      if (n && !active) {
        const used =
          kind === "specialties"
            ? "select id from doctors where active and specialty=$1 union all select id from services where active and specialty=$1"
            : "select id from services where active and category=$1";
        if ((await q(used, [n])).length) return fail("linked");
      }
      const args = [name, arabic, active];
      n = (
        await q(
          n
            ? "update " +
                kind +
                " set name=$1,arabic=$2,active=$3 where id=$4 returning id"
            : "insert into " +
                kind +
                "(name,arabic,active) values($1,$2,$3) returning id",
          n ? [...args, n] : args,
        )
      )[0].id;
    } else {
      const dr = kind === "doctors",
        a = dr ? "doctor" : "service",
        other = dr ? "service" : "doctor";
      if (
        !Array.isArray(links) ||
        links.length > 1000 ||
        links.some((v: unknown) => !id(v)) ||
        new Set(links).size !== links.length
      )
        return fail();
      if (
        (
          await q(
            "select id from " +
              (dr ? "services" : "doctors") +
              " where id=any($1::int[])",
            [links],
          )
        ).length !== links.length
      )
        return fail();
      if (
        specialty != null &&
        (!id(specialty) ||
          !(
            await q(
              "select id from specialties where id=$1 and (active or not $2::boolean)",
              [specialty, active],
            )
          ).length)
      )
        return fail();
      if (
        n &&
        (
          await q(
            "select id from appointments where " +
              a +
              "=$1 and " +
              open +
              " and (not $2::boolean or not (" +
              other +
              "=any($3::int[]))) limit 1",
            [n, active, links],
          )
        ).length
      )
        return fail("existing");
      if (dr) {
        let photo = null;
        if (b.upload != null) {
          if (
            typeof b.upload !== "string" ||
            !/^data:image\/(png|jpeg);base64,/.test(b.upload)
          )
            return fail();
          try {
            const bytes = Buffer.from(b.upload.split(",")[1], "base64");
            if (bytes.length > 2097152) return fail();
            const image = sharp(bytes, { limitInputPixels: 16000000 });
            if (!["jpeg", "png"].includes((await image.metadata()).format))
              return fail();
            photo = await image.rotate().resize(256, 256).jpeg().toBuffer();
          } catch {
            return fail();
          }
        }
        const args = [name, arabic, active, specialty ?? null, photo];
        n = (
          await q(
            n
              ? "update doctors set name=$1,arabic=$2,active=$3,specialty=$4,portrait=case when $6::boolean then $5::bytea else portrait end where id=$7 returning id"
              : "insert into doctors(name,arabic,active,specialty,portrait) values($1,$2,$3,$4,$5) returning id",
            n ? [...args, b.upload !== undefined, n] : args,
          )
        )[0].id;
      } else {
        if (!prices) return deny();
        if (
          !arabic ||
          !id(category) ||
          !(
            await q(
              "select id from categories where id=$1 and (active or not $2::boolean)",
              [category, active],
            )
          ).length ||
          !Number.isInteger(duration) ||
          duration < 5 ||
          duration > 480 ||
          typeof b.price !== "string" ||
          !/^\d{1,9}(\.\d{1,2})?$/.test(b.price)
        )
          return fail();
        const [whole, fraction = ""] = b.price.split(".");
        const fils = String(
          BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0")),
        );
        const args = [
          name,
          arabic,
          active,
          specialty ?? null,
          category,
          description,
          duration,
          fils,
        ];
        n = (
          await q(
            n
              ? "update services set name=$1,arabic=$2,active=$3,specialty=$4,category=$5,description=$6,duration=$7,price_fils=$8 where id=$9 returning id"
              : "insert into services(name,arabic,active,specialty,category,description,duration,price_fils) values($1,$2,$3,$4,$5,$6,$7,$8) returning id",
            n ? [...args, n] : args,
          )
        )[0].id;
        if (!old || String(old.price_fils) !== fils)
          await q(
            "insert into price_history(service,fils,actor) values($1,$2,$3)",
            [n, fils, u.id],
          );
      }
      await q("delete from eligible where " + a + "=$1", [n]);
      await q(
        "insert into eligible(" +
          a +
          "," +
          other +
          ") select $1::int,unnest($2::int[])",
        [n, links],
      );
    }
  }
  await q("update catalog_state set revision=revision+1 where singleton");
  await audit(
    kind +
      " #" +
      n +
      (kind === "leave"
        ? " " + b.from + " " + b.to + " " + (b.restore ? "restore" : "off")
        : ""),
  );
  return [200, { id: n }];
}
