import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
import { fileNumber } from "./registration.js";
const safe = (v: unknown) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const font = (s: string) =>
  readFileSync(
    "node_modules/@fontsource-variable/cairo/files/cairo-" +
      s +
      "-wght-normal.woff2",
    "base64",
  );
export async function render(s: any) {
  const local = process.argv.includes("--demo");
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || undefined,
    chromiumSandbox: !local,
    timeout: 15000,
  });
  try {
    const p = await browser.newPage({
      javaScriptEnabled: false,
      offline: true,
    });
    const pair = (en: string, ar: string, cls = "") =>
      `<div class="row ${cls}"><div lang="en">${safe(en)}</div><div lang="ar" dir="rtl">${safe(ar)}</div></div>`;
    const info = (en: string, v: string, ar: string) =>
      `<div class="info"><b>${safe(en)}</b><span dir="auto">${safe(v)}</span><b dir="rtl">${safe(ar)}</b></div>`;
    const c = s.content;
    await p.setContent(`<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:CA;src:url(data:font/woff2;base64,${font("arabic")});font-weight:200 1000}
@font-face{font-family:CL;src:url(data:font/woff2;base64,${font("latin")});font-weight:200 1000}
@page{size:A4;margin:16mm 16mm 22mm}body{font:10pt/1.65 CA,CL,sans-serif;color:#172b24;margin:0;overflow-wrap:anywhere}
header{display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #145c43;padding-bottom:8px}
.logo{width:150px;height:68px;overflow:hidden}img{width:100%;height:100%;object-fit:contain}.original{height:auto;transform:translateY(-29%)}
.row,.info{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin:10px 0;white-space:pre-wrap}
.info{grid-template-columns:1fr 2fr 1fr;gap:6px;text-align:center;border-bottom:1px solid #cedbd4;margin:0;padding:5px 0;break-inside:avoid}
.info b:first-child{text-align:left}.info b:last-child{text-align:right}
.title{font-size:14pt;font-weight:750;color:#145c43}.sign{break-inside:avoid;margin-top:30px}.sign .row{border-bottom:1px solid #76887e;padding-bottom:26px}
small{font-size:9pt;color:#56665e}.notice{color:#924631;font-size:9pt}section{break-inside:avoid}
</style><header><div class="logo"><img class="${s.custom ? "" : "original"}" src="data:image/png;base64,${s.logo}"></div><div>${safe(s.nameEn)}<br><span dir="rtl">${safe(s.nameAr)}</span><br><small>${safe(s.ref)} · V${s.version} · ${safe(s.date)}</small></div></header>
${pair("Training only · Not for clinical use", "للتجربة فقط · غير مخصص للاستخدام الطبي", "notice")}
${pair(c.en, c.ar, "title")}
${info("Patient ID", fileNumber(s.patient), "رقم الملف")}
${info("Patient", s.name + (s.arabic ? " / " + s.arabic : ""), "المريض")}
${info("Date of birth", s.dob || "—", "تاريخ الميلاد")}
${info("Doctor", s.doctor, "الطبيب")}
${info("Service", s.service + (s.serviceAr ? " / " + s.serviceAr : ""), "الخدمة")}
${info("Visit", s.visit + " · " + s.stamp, "الزيارة")}
${pair(c.textEn, c.textAr)}
${c.fields.map((f: any, i: number) => info(f.en, s.values[i] || "—", f.ar)).join("")}
<div class="sign">${pair("Patient / legal guardian signature", "توقيع المريض أو ولي الأمر")}${pair("Doctor signature", "توقيع الطبيب")}${pair("Witness / interpreter if applicable", "توقيع الشاهد أو المترجم عند الحاجة")}</div>`);
    await p.evaluate("document.fonts.ready.then(()=>true)");
    return await p.pdf({
      format: "A4",
      preferCSSPageSize: true,
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate:
        '<div style="width:100%;font-size:9px;text-align:center">' +
        safe(s.ref) +
        " · V" +
        s.version +
        ' &nbsp; | &nbsp; <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
    });
  } finally {
    await browser.close();
  }
}
