import ExcelJS from "exceljs";
import {
  fields,
  dates,
  monetary,
  numeric,
  titles,
  type Sheet,
} from "./report-fields.js";
import { readFileSync } from "node:fs";
import sharp from "sharp";
const en = (s: string) => s.split("|")[0];
const fill = (argb: string): ExcelJS.Fill => ({
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF" + argb },
});
export async function workbook(
  sheets: Sheet[],
  period: string,
  stamp: string,
  clinic: string,
  logo?: Buffer,
) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Med Art Clinic";
  const png = await sharp(logo || readFileSync("public/logo.png"))
    .trim()
    .resize(140, 54, { fit: "contain", background: "#ffffff" })
    .png()
    .toBuffer();
  const image = wb.addImage({
    base64: "data:image/png;base64," + png.toString("base64"),
    extension: "png",
  });
  for (const { key, columns, rows } of sheets) {
    const ws = wb.addWorksheet(en(titles[key]), {
      views: [{ state: "frozen", ySplit: 5, showGridLines: false }],
      properties: { tabColor: { argb: "FF145C43" } },
      pageSetup: {
        paperSize: 9,
        orientation: "landscape",
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        printTitlesRow: "1:5",
        horizontalCentered: true,
      },
    });
    ws.headerFooter.oddFooter = "&LConfidential    Dubai time&R&P / &N";
    const overview = key === "summary" || key === "revenue";
    const n = overview ? 3 : columns.length;
    const end = Math.max(3, n);
    ws.columns = overview
      ? [{ width: 30 }, { width: 46 }, { width: 22 }]
      : columns.map((k) => ({
          width: Math.max(
            18,
            en(fields[k]).length + 5,
            ...rows
              .slice(0, 200)
              .map((r) => Math.min(36, String(r[k] ?? "").length + 4)),
            dates.includes(k) ? 24 : 0,
          ),
        }));
    for (let i = 1; i <= 3; i++) {
      ws.mergeCells(i, 1, i, end - 1);
      const c = ws.getCell(i, 1);
      c.value = [
        clinic + "   /   " + en(titles[key]),
        period,
        "Exported " + stamp + "  ·  Dubai  ·  AED",
      ][i - 1];
      c.font = {
        name: "Calibri",
        bold: i === 1,
        size: i === 1 ? 15 : 10,
        color: { argb: "FF145C43" },
      };
      c.alignment = { vertical: "middle", indent: 1, shrinkToFit: true };
      ws.getRow(i).height = i === 1 ? 26 : 18;
    }
    if (!overview && n <= 4) ws.getColumn(1).width = 48;
    ws.getColumn(end).width = Math.max(22, ws.getColumn(end).width || 0);
    ws.addImage(
      image,
      ws.getColumn(end).letter + "1:" + ws.getColumn(end).letter + "3",
    );
    ws.getRow(4).height = 6;
    function style(row: ExcelJS.Row, head = false, total = false) {
      row.height = head ? 28 : 23;
      row.eachCell({ includeEmpty: true }, (c, j) => {
        const k = columns[j - 1];
        c.fill = fill(
          head
            ? "145C43"
            : total
              ? "D6EAE0"
              : row.number % 2
                ? "EDEFEF"
                : "F8F8F4",
        );
        c.font = {
          name: "Calibri",
          size: 11,
          bold: head || total,
          color: { argb: head ? "FFFFFFFF" : "FF192520" },
        };
        c.alignment = {
          vertical: "middle",
          indent: 1,
          shrinkToFit: true,
          horizontal: !head && numeric.includes(k) ? "right" : "left",
        };
        if (monetary.includes(k))
          c.numFmt = '"AED" #,##0.00;[Red]("AED" #,##0.00);"–"';
        if (dates.includes(k)) c.numFmt = "dd mmm yyyy hh:mm";
      });
    }
    if (overview) {
      const notes: Record<string, string> = {
        count: "Scheduled, including cancellations",
        attended: "Scheduled appointments with a visit",
        complete: "Completed appointments",
        missed: "Marked as no-show",
        cancel: "Marked as cancelled",
        follow: "Scheduled follow-up appointments",
        visits: "Visits by check-in date",
        procedures: "Procedures by start date",
        bookedValue: "Excludes cancellations and no-shows",
        billed: "Invoice issue date, after discounts",
        received: "Deposits and payments by posting date",
        refunded: "Refunds by posting date",
        net: "Collected less refunds",
        outstanding: "All unpaid balances through end date",
        period: "Dubai calendar dates",
      };
      const h = ws.getRow(5);
      h.values = ["Metric", "Scope", "Value"];
      style(h, true);
      for (const k of columns) {
        const v = rows[0][k],
          isCash = monetary.includes(k);
        const line = ws.addRow([
          en(fields[k]),
          notes[k],
          isCash ? Number(v) / 100 : v,
        ]);
        style(line, false, k === "net");
        for (let j = 1; j <= 3; j++) {
          const c = line.getCell(j);
          c.numFmt = "General";
          c.alignment = {
            vertical: "middle",
            indent: 1,
            horizontal: j === 3 ? "right" : "left",
            shrinkToFit: true,
          };
        }
        if (isCash)
          line.getCell(3).numFmt = '"AED" #,##0.00;[Red]("AED" #,##0.00);"–"';
        if (k === "period") line.getCell(3).numFmt = "@";
      }
      ws.autoFilter = "A5:C" + (5 + columns.length);
      continue;
    }
    const header = ws.getRow(5);
    header.values = columns.map((k) => en(fields[k]));
    style(header, true);
    for (const r of rows) {
      const line = ws.addRow(
        columns.map((k) => {
          const value = r[k];
          if (value == null || value === "") return "";
          if (dates.includes(k))
            return new Date(String(value).replace(" ", "T") + ":00Z");
          if (monetary.includes(k)) return Number(value) / 100;
          if (typeof value === "string")
            return value.replace(/^[\s]*[=+@-]/, (m) => "'" + m);
          return value;
        }),
      );
      style(line);
    }
    ws.autoFilter = {
      from: { row: 5, column: 1 },
      to: { row: 5 + rows.length, column: n },
    };
    if (
      rows.length &&
      columns.some((k) => numeric.includes(k)) &&
      key !== "summary" &&
      key !== "revenue"
    ) {
      const total = ws.getRow(6 + rows.length);
      total.values = columns.map((k, j) => {
        if (!numeric.includes(k)) return j === 0 ? "Visible total" : "";
        const letter = ws.getColumn(j + 1).letter;
        return {
          formula:
            "SUBTOTAL(109," + letter + "6:" + letter + (5 + rows.length) + ")",
          result:
            rows.reduce((v, r) => v + Number(r[k] || 0), 0) /
            (monetary.includes(k) ? 100 : 1),
        };
      });
      style(total, false, true);
    }
  }
  return Buffer.from(await wb.xlsx.writeBuffer()).toString("base64");
}
