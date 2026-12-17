import type { Query } from "./db.js";
import { render } from "./consent-print.js";
import {
  createHash,
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
const demo = process.argv.includes("--demo");
function key() {
  if (
    process.env.CONSENT_KEY &&
    /^[a-f0-9]{64}$/i.test(process.env.CONSENT_KEY)
  )
    return Buffer.from(process.env.CONSENT_KEY, "hex");
  if (!demo) throw Error("Missing key");
  if (process.argv.includes("--test-db")) return randomBytes(32);
  const path = ".data-consent-key";
  if (!existsSync(path))
    writeFileSync(path, randomBytes(32), { mode: 0o600, flag: "wx" });
  return readFileSync(path);
}
let secret: Buffer;
function seal(bytes: Buffer, context: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", (secret ??= key()), iv);
  cipher.setAAD(Buffer.from(context));
  return Buffer.concat([
    iv,
    cipher.update(bytes),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}
export function unseal(raw: Uint8Array, context: string) {
  const bytes = Buffer.from(raw),
    cipher = createDecipheriv(
      "aes-256-gcm",
      (secret ??= key()),
      bytes.subarray(0, 12),
    );
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([
    cipher.update(bytes.subarray(12, -16)),
    cipher.final(),
  ]);
}
const digest = (b: Buffer | string) =>
  createHash("sha256").update(b).digest("hex");
const id = (v: any) => Number.isInteger(v) && v > 0 && v <= 2147483647;
const txt = (s: any, n: number) =>
  typeof s === "string" && s.trim() && s.length <= n;
const bilingual = (x: any) =>
  txt(x?.en, 120) &&
  txt(x.ar, 120) &&
  /[a-z]/i.test(x.en) &&
  /[؀-ۿ]/.test(x.ar);
const visits = `select v.id as visit,a.patient,a.service as sid,p.name,p.arabic,to_char(p.dob,'YYYY-MM-DD') as dob,v.doctor_name as doctor,v.service_name as service,s.arabic as "serviceAr",to_char(a.starts at time zone 'Asia/Dubai','YYYY-MM-DD HH24:MI') as stamp from visits v join appointments a on a.id=v.appointment join patients p on p.id=a.patient join services s on s.id=a.service`;
export async function consent(
  q: Query,
  u: { id: number; rights: string[] },
  path: string,
  b: any,
  audit: (s: string) => Promise<any>,
): Promise<[number, unknown]> {
  const has = (k: string) => u.rights.includes(k),
    manage = has("consent.manage"),
    medical = has("consent.approve"),
    review = has("consent.review"),
    read = has("consent.read") && has("patient.view");
  const deny = async (): Promise<[number, null]> => {
    await audit("denied");
    return [403, null];
  };
  const invalid: [number, null] = [400, null],
    stale: [number, null] = [409, null];
  if (!b || !(manage || medical || review || read)) return deny();
  const v = b.version;
  if (path === "list") {
    const versions = await q(
      `select v.*,r.issued is not null and r.retired is null as live,r.retired is not null as retired, exists(select 1 from approvals where version=v.id and stage='medical') as medical,exists(select 1 from approvals where version=v.id and stage='review') as reviewed,array(select service from required_forms where version=v.id) as services from versions v left join releases r on r.version=v.id ${manage || medical || review ? "" : "where r.issued is not null and r.retired is null"} order by v.id desc`,
    );
    return [
      200,
      {
        versions,
        services: await q(
          "select id,name,arabic from services where active order by name",
        ),
      },
    ];
  }
  if (path === "draft") {
    if (!manage) return deny();
    const { content: c, services } = b;
    if (
      !bilingual(c) ||
      !txt(c.textEn, 6000) ||
      !txt(c.textAr, 6000) ||
      !/[a-z]/i.test(c.textEn) ||
      !/[؀-ۿ]/.test(c.textAr) ||
      !Array.isArray(c.fields) ||
      c.fields.length > 20 ||
      !c.fields.every(
        (f: any) => bilingual(f) && typeof f.required === "boolean",
      ) ||
      !Array.isArray(services) ||
      !services.length ||
      !services.every(id) ||
      services.length > 100
    )
      return invalid;
    if (
      (
        await q("select id from services where active and id=any($1::int[])", [
          services,
        ])
      ).length !== services.length
    )
      return invalid;
    let template = b.template;
    if (template !== undefined) {
      if (
        !id(template) ||
        !(
          await q("select id from templates where id=$1 for update", [template])
        ).length
      )
        return invalid;
      if (
        (
          await q(
            "select max(version) as latest from versions where template=$1",
            [template],
          )
        )[0].latest !== b.base
      )
        return stale;
    } else
      template = (
        await q("insert into templates default values returning id")
      )[0].id;
    const [{ id: n }] = await q(
      "insert into versions(template,version,content,author) values($1,$2,$3::jsonb,$4) returning id",
      [
        template,
        (b.base && b.template ? b.base : 0) + 1,
        JSON.stringify(c),
        u.id,
      ],
    );
    await q(
      "insert into required_forms(version,service) select $1::int,unnest($2::int[])",
      [n, services],
    );
    await audit("draft #" + n);
    return [200, { id: n }];
  }
  if (["medical", "review", "activate", "retire"].includes(path)) {
    if (!id(v)) return invalid;
    if (!(path === "medical" ? medical : path === "review" ? review : manage))
      return deny();
    const [version] = await q(
      "select v.* from versions v join templates t on t.id=v.template where v.id=$1 for update of t",
      [v],
    );
    if (!version) return invalid;
    const approvals = await q(
      "select actor,stage from approvals where version=$1",
      [v],
    );
    if (path === "retire") {
      if (
        !(
          await q(
            "update releases set retired=now() where version=$1 and retired is null returning version",
            [v],
          )
        ).length
      )
        return stale;
    } else {
      if (
        (
          await q("select id from versions where template=$1 and version>$2", [
            version.template,
            version.version,
          ])
        ).length ||
        (await q("select version from releases where version=$1", [v])).length
      )
        return stale;
      if (path === "activate") {
        if (approvals.length !== 2) return stale;
        await q(
          "update releases set retired=now() where template=$1 and retired is null",
          [version.template],
        );
        await q(
          "insert into releases(version,template,actor) values($1,$2,$3)",
          [v, version.template, u.id],
        );
      } else {
        if (
          version.author === u.id ||
          approvals.some((a) => a.actor === u.id || a.stage === path)
        )
          return stale;
        await q("insert into approvals(version,stage,actor) values($1,$2,$3)", [
          v,
          path,
          u.id,
        ]);
      }
    }
    await audit(path + " #" + v);
    return [200, true];
  }
  if (path === "sample" && (manage || medical || review) && id(v)) {
    const [item] = await q("select content,version from versions where id=$1", [
      v,
    ]);
    if (!item) return invalid;
    const [clinic] = await q("select config,logo_png from clinic_settings");
    const ref = "SAMPLE";
    const pdf = await render({
      ...item,
      patient: 0,
      visit: 0,
      name: "Sample / مثال",
      doctor: "—",
      service: "—",
      ref,
      date: "",
      stamp: "",
      nameEn: clinic.config.nameEn || "Med Art Clinics",
      nameAr: clinic.config.nameAr || "ميد آرت كلينيكس",
      custom: !!clinic.logo_png,
      logo: Buffer.from(
        clinic.logo_png || readFileSync("public/logo.png"),
      ).toString("base64"),
      values: [],
    });
    await audit("sample #" + v);
    return [
      200,
      { bytes: pdf.toString("base64"), ref, mime: "application/pdf" },
    ];
  }
  if (!read) return deny();
  if (path === "record" && id(b.patient)) {
    await audit("forms #" + b.patient);
    return [
      200,
      {
        visits: await q(visits + " where a.patient=$1 order by a.starts desc", [
          b.patient,
        ]),
        issued: await q(
          "select f.id,f.ref,f.visit,f.version,v.version as number,v.content->>'en' as title,v.content->>'ar' as arabic,s.form is not null as signed from issued_forms f join versions v on v.id=f.version join visits z on z.id=f.visit join appointments a on a.id=z.appointment left join signed_forms s on s.form=f.id where a.patient=$1 order by f.id desc",
          [b.patient],
        ),
      },
    ];
  }
  if (path === "issue" || path === "preview") {
    if (!has("consent.issue") || !has("document.print")) return deny();
    if (!id(v) || !id(b.visit) || !id(b.patient)) return invalid;
    const [visit] = await q(visits + " where v.id=$1 and a.patient=$2", [
      b.visit,
      b.patient,
    ]);
    if (!visit) return invalid;
    const [version] = await q(
      "select v.content,v.version from versions v join releases r on r.version=v.id join required_forms f on f.version=v.id where r.retired is null and v.id=$1 and f.service=$2 for update of r",
      [v, visit.sid],
    );
    if (
      !version ||
      (
        await q("select id from issued_forms where version=$1 and visit=$2", [
          v,
          b.visit,
        ])
      ).length
    )
      return stale;
    if (
      !Array.isArray(b.values) ||
      b.values.length !== version.content.fields.length ||
      !version.content.fields.every(
        (f: any, i: number) =>
          typeof b.values[i] === "string" &&
          b.values[i].length <= 300 &&
          (!f.required || b.values[i].trim()),
      )
    )
      return invalid;
    const [clinic] = await q(
      "select config,logo_png,to_char(now() at time zone 'Asia/Dubai','YYYY-MM-DD') as date from clinic_settings",
    );
    const ref =
      path === "preview"
        ? "PREVIEW"
        : "MA-C-" + randomBytes(7).toString("hex").toUpperCase();
    const snapshot = {
      ...visit,
      ...version,
      date: clinic.date,
      values: b.values,
      ref,
      nameEn: clinic.config.nameEn || "Med Art Clinics",
      nameAr: clinic.config.nameAr || "ميد آرت كلينيكس",
      custom: !!clinic.logo_png,
      logo: Buffer.from(
        clinic.logo_png || readFileSync("public/logo.png"),
      ).toString("base64"),
    };
    const pdf = await render(snapshot);
    if (path === "preview") {
      await audit("preview #" + v);
      return [
        200,
        { ref, mime: "application/pdf", bytes: pdf.toString("base64") },
      ];
    }
    const [result] = await q(
      "insert into issued_forms(ref,visit,version,actor,snapshot,pdf,digest) values($1,$2,$3,$4,$5,$6,$7) returning id,ref",
      [
        ref,
        b.visit,
        v,
        u.id,
        seal(Buffer.from(JSON.stringify(snapshot)), ref + "data"),
        seal(pdf, ref + "pdf"),
        digest(pdf),
      ],
    );
    await audit("issue #" + result.id);
    return [200, result];
  }
  if (!id(b.id) || !id(b.patient)) return invalid;
  const [f] = await q(
    "select f.id,f.ref,f.pdf,f.digest,s.payload,s.mime,s.digest as checksum from issued_forms f join visits v on v.id=f.visit join appointments a on a.id=v.appointment left join signed_forms s on s.form=f.id where f.id=$1 and a.patient=$2 for update of f",
    [b.id, b.patient],
  );
  if (!f) return [404, null];
  if (path === "upload") {
    if (!has("consent.upload")) return deny();
    if (f.payload) return stale;
    if (typeof b.bytes !== "string" || b.ref !== f.ref) return invalid;
    const bytes = Buffer.from(b.bytes, "base64");
    if (!bytes.length || bytes.length > 5242880) return invalid;
    let mime;
    try {
      if (bytes.subarray(0, 5).toString() === "%PDF-") {
        const doc = await PDFDocument.load(bytes, {
          throwOnInvalidObject: true,
        });
        if (
          !doc.getPageCount() ||
          doc.getPageCount() > 60 ||
          Array.from(doc.context.enumerateIndirectObjects()).some(([, x]) =>
            /\/(JavaScript|JS|Launch|OpenAction|EmbeddedFiles|RichMedia|AA)\b/.test(
              x.toString(),
            ),
          )
        )
          return invalid;
        mime = "application/pdf";
      } else {
        const img = sharp(bytes, { limitInputPixels: 20000000 }),
          meta = await img.metadata();
        if (!["jpeg", "png"].includes(meta.format)) return invalid;
        await img.resize(32).toBuffer();
        mime = "image/" + meta.format;
      }
    } catch {
      return invalid;
    }
    await q(
      "insert into signed_forms(form,actor,payload,mime,digest) values($1,$2,$3,$4,$5)",
      [f.id, u.id, seal(bytes, f.ref + "signed"), mime, digest(bytes)],
    );
    await audit("upload #" + f.id);
    return [200, true];
  }
  if (path === "pdf" || path === "signed") {
    const signed = path === "signed";
    if (!has(signed ? "consent.download" : "document.print")) return deny();
    if (signed && !f.payload) return [404, null];
    const buf = unseal(signed ? f.payload : f.pdf, f.ref + path);
    if (digest(buf) !== (signed ? f.checksum : f.digest)) return stale;
    await audit(path + " #" + f.id);
    return [
      200,
      {
        bytes: buf.toString("base64"),
        mime: signed ? f.mime : "application/pdf",
        ref: f.ref,
      },
    ];
  }
  return [404, null];
}
