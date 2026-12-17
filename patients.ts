import type { Query } from "./db.js";
import { createHmac } from "node:crypto";
import {
  core,
  personal,
  contact,
  fields,
  options,
  reported,
  phone,
  digits,
} from "./registration.js";
const key =
  process.env.DOCUMENT_INDEX_KEY ||
  (process.argv.includes("--demo") ? "synthetic-only-index" : "");
function digest(s: string) {
  const n = digits(s).toUpperCase().replace(/[\s-]/g, "");
  return key.length >= 16 && /^[A-Z0-9]{5,24}$/.test(n)
    ? createHmac("sha256", key).update(n).digest("hex")
    : null;
}
export async function patients(
  q: Query,
  u: { rights: string[]; id: number },
  action: string,
  body: any,
  audit: (e: string) => Promise<any>,
): Promise<[number, unknown]> {
  const has = (right: string) => u.rights.includes(right);
  const deny = async (): Promise<[number, null]> => {
    await audit("denied");
    return [403, null];
  };
  if (!has("patient.view")) return deny();
  if (action === "POST /patients/rules") {
    if (!has("settings.manage")) return deny();
    const { required, revision } = body || {};
    if (
      !Array.isArray(required) ||
      required.length > fields.length ||
      required.some((k) => !fields.includes(k)) ||
      !Number.isSafeInteger(revision)
    )
      return [400, null];
    const [result] = await q(
      "update registration_rules set required=$1::jsonb,revision=revision+1 where singleton and revision=$2 returning revision,required",
      [JSON.stringify(required), revision],
    );
    if (!result) return [409, null];
    await audit("rules #" + result.revision);
    return [200, result];
  }
  if (action === "POST /patients/identity") {
    if (!has("identity.search")) return deny();
    const d = typeof body?.document === "string" && digest(body.document);
    if (!d) return [400, null];
    const [match] = await q(
      "select patient from patient_documents_index where digest=$1",
      [d],
    );
    await audit("lookup");
    return [200, { id: match?.patient || null }];
  }
  if (action === "POST /patients/profile") {
    if (!Number.isSafeInteger(body?.id)) return [400, null];
    const args = [body.id];
    const [patient] = await q(
      `select p.id,p.name,p.mobile,p.arabic,p.contact,to_char(p.dob,'YYYY-MM-DD') dob,to_char(p.registered at time zone 'Asia/Dubai','YYYY-MM-DD HH24:MI') registered,e.name as registrar from patients p left join accounts a on a.id=p.registered_by left join employees e on e.id=a.employee where p.id=$1`,
      args,
    );
    if (!patient) return [404, null];
    const visits = await q(
      `select v.id,v.doctor_name doctor,v.service_name service,a.status,to_char(a.starts at time zone 'Asia/Dubai','YYYY-MM-DD HH24:MI') stamp ${has("finance.view") ? ",v.price_fils::text fils" : ""} from visits v join appointments a on a.id=v.appointment where a.patient=$1 order by a.starts desc,v.id desc`,
      args,
    );
    const appointments = await q(
      `select a.id,a.status,a.followup,coalesce(v.doctor_name,d.name) doctor,coalesce(v.service_name,s.name) service,to_char(a.starts at time zone 'Asia/Dubai','YYYY-MM-DD HH24:MI') stamp from appointments a join doctors d on d.id=a.doctor join services s on s.id=a.service left join visits v on v.appointment=a.id where a.patient=$1 order by a.starts desc,a.id desc`,
      args,
    );
    const procedures = await q(
      `select r.id,v.doctor_name doctor,v.service_name service,to_char(r.started at time zone 'Asia/Dubai','YYYY-MM-DD HH24:MI') stamp,case when r.finished is null then 'progress' else 'completed' end status from procedures r join visits v on v.id=r.visit join appointments a on a.id=v.appointment where a.patient=$1 order by r.started desc`,
      args,
    );
    if (has("medical.view"))
      patient.reported = (
        await q("select reported from intake where patient=$1", args)
      )[0]?.reported;
    await audit("profile #" + patient.id);
    return [
      200,
      {
        patient,
        visits,
        appointments,
        procedures,
        followup: appointments.filter((a) => a.followup),
      },
    ];
  }
  if (action !== "POST /patients/register" || !has("patient.create"))
    return deny();
  const input = body?.fields;
  if (!input || typeof input !== "object" || Array.isArray(input))
    return [400, null];
  const data: Record<string, string> = {};
  for (const k of Object.keys(input)) {
    if (
      ![...personal, ...contact, "source", ...reported].includes(k) ||
      typeof input[k] !== "string" ||
      input[k].length > (reported.includes(k) ? 500 : 120)
    )
      return [400, null];
    const v = input[k].normalize("NFKC").trim().replace(/\s+/g, " ");
    if (!v) continue;
    if (options[k] && !options[k].includes(v)) return [400, null];
    data[k] = v;
  }
  if (reported.some((k) => data[k]) && !has("intake.create")) return deny();
  const [rules] = await q(
    "select required,to_char(now() at time zone 'Asia/Dubai','YYYY-MM-DD') today from registration_rules where singleton for update",
  );
  const { first, last, dob, arabic, email, document } = data;
  const mobile = phone(data.mobile || "");
  const d = document ? digest(document) : null;
  if (
    [...core, ...rules.required].some((k) => !data[k]) ||
    !/^\+[1-9]\d{7,14}$/.test(mobile) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(dob) ||
    dob < "1900-01-01" ||
    dob > rules.today ||
    isNaN(Date.parse(dob)) ||
    new Date(dob).toISOString().slice(0, 10) !== dob ||
    (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
    (document && !d) ||
    ![first, last].every((x) => /\p{L}/u.test(x))
  )
    return [400, null];
  const name = first + " " + last,
    norm = name.toLowerCase().replace(/\s/g, "");
  const matches = await q(
    `select p.id,p.name,p.mobile,coalesce(i.digest=$1,false) or (p.name_key=$2 and (p.dob=$3 or p.mobile=$4)) as certain from patients p left join patient_documents_index i on i.patient=p.id where i.digest=$1 or (p.name_key=$2 and (p.dob=$3 or p.dob is null)) or p.mobile=$4 order by p.id`,
    [d, norm, dob, mobile],
  );
  const blocked = matches.some((m) => m.certain);
  if (
    matches.length &&
    (blocked || body.review !== matches.map((m) => m.id).join(","))
  ) {
    await audit("duplicate");
    return [
      200,
      {
        matches: matches.map(({ id, name, mobile }) => ({ id, name, mobile })),
        blocked,
      },
    ];
  }
  const subset = (keys: string[]) =>
    JSON.stringify(
      Object.fromEntries(keys.filter((k) => data[k]).map((k) => [k, data[k]])),
    );
  const [{ id }] = await q(
    "insert into patients(name,mobile,first_name,last_name,arabic,dob,name_key,registered_by,contact) values($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb) returning id",
    [
      name,
      mobile,
      first,
      last,
      arabic || null,
      dob,
      norm,
      u.id,
      subset(fields),
    ],
  );
  if (d) await q("insert into patient_documents_index values($1,$2)", [id, d]);
  if (reported.some((k) => data[k]))
    await q(
      "insert into intake(patient,reported,recorded_by) values($1,$2::jsonb,$3)",
      [id, subset(reported), u.id],
    );
  await audit((matches.length ? "reviewed" : "registered") + " #" + id);
  return [200, { id }];
}
