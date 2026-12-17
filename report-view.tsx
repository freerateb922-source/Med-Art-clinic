import { fileNumber } from "./registration.js";
import { useState, useEffect } from "react";
import { Download, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import {
  titles,
  fields,
  monetary,
  translate,
  type Sheet,
} from "./report-fields.js";
import { labels } from "./labels.js";
type Options = {
  allowed: string[];
  today: string;
  doctors: { id: number; name: string }[];
  services: { id: number; name: string }[];
  methods: { id: number; en: string; ar: string }[];
};
const defaults = {
  from: "",
  to: "",
  doctor: 0,
  service: 0,
  status: "",
  method: 0,
  state: "",
  patient: 0,
};
const choices = [
  "booked",
  "confirmed",
  "arrived",
  "progress",
  "completed",
  "cancelled",
  "absent",
];
const currency = new Intl.NumberFormat("en-AE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export function Reports({
  api,
  t,
  ar,
  rights,
  patients,
}: {
  patients: { id: number; name: string }[];
  api: (p: string, d: object) => Promise<any>;
  t: (k: string) => string;
  ar: boolean;
  rights: string[];
}) {
  const [opt, O] = useState<Options>(),
    [f, F] = useState({ ...defaults, report: "all" }),
    [sheets, S] = useState<Sheet[]>([]),
    [index, I] = useState(0),
    [page, P] = useState(0),
    [columns, C] = useState<string[]>([]),
    [error, E] = useState(false),
    [busy, B] = useState(false),
    [down, D] = useState(false);
  const can = rights.includes("report.export"),
    fin = rights.includes("finance.view");
  const dir = ["patients", "newPatients"].includes(f.report),
    all = f.report === "all";
  const label = (s: string) => translate(s, ar);
  const money = (v: string | number) =>
    "AED " + currency.format(Number(v) / 100);
  function update(p: Partial<typeof f>) {
    F({ ...f, ...p });
    S([]);
    I(0);
    P(0);
    C([]);
    E(false);
  }
  useEffect(() => {
    api("/api/reports/options", {})
      .then((x) => {
        O(x);
        update({ from: x.today, to: x.today });
      })
      .catch(() => E(true));
  }, []);
  useEffect(() => {
    if (!opt) return;
    if (!f.from || !f.to || f.from > f.to) {
      B(false);
      E(true);
      return;
    }
    let alive = true;
    B(true);
    const id = setTimeout(
      () =>
        api("/api/reports/preview", f)
          .then((x) => {
            if (alive) {
              S(x);
              C(x[0].columns);
            }
          })
          .catch(() => alive && E(true))
          .finally(() => alive && B(false)),
      220,
    );
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [f]);
  async function download() {
    D(true);
    E(false);
    try {
      const { bytes } = await api("/api/reports/export", {
        ...f,
        columns: all ? [] : columns,
      });
      const a = document.createElement("a");
      const url = URL.createObjectURL(
        new Blob([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
      );
      a.href = url;
      a.download =
        "MedArt-" +
        f.report +
        (f.report === "patients" ? "" : "-" + f.from + "-" + f.to) +
        ".xlsx";
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      E(true);
    } finally {
      D(false);
    }
  }
  const sheet = sheets[index],
    summary = sheet?.key === "summary" || sheet?.key === "revenue";
  const display = (k: string, v: string | number) => {
    if (monetary.includes(k)) return money(v);
    if (ar && typeof v === "string") {
      if (k === "status")
        return t(choices.find((c) => labels[c].split("|")[0] === v) || v);
      if (k === "type")
        return v === "Follow-up"
          ? t("followup")
          : v === "Standard"
            ? t("rpStandard")
            : t("fin" + v);
      if (k === "paymentState") return t("rp" + v);
      if (k === "method") return opt?.methods.find((x) => x.en === v)?.ar || v;
    }
    return v;
  };
  return (
    <div className="report-view">
      {error && <p role="alert">{t("rpError")}</p>}
      {opt && (
        <fieldset disabled={down}>
          <section className="box">
            <div className="title">
              <h2>{t("rpSetup")}</h2>
              <div className="rp-actions">
                <button onClick={() => update({})} aria-label={t("reload")}>
                  <RefreshCw />
                </button>
                {can && (
                  <button
                    className="primary"
                    disabled={!sheet || !columns.length || busy}
                    onClick={download}
                  >
                    <Download />
                    {down ? t("rpWait") : t("rpExcel")}
                  </button>
                )}
              </div>
            </div>
            <div className="rp-fields">
              <label>
                {t("rpType")}
                <select
                  name="report"
                  value={f.report}
                  onChange={(e) =>
                    update({
                      ...defaults,
                      from: f.from,
                      to: f.to,
                      report: e.target.value,
                    })
                  }
                >
                  {opt.allowed.map((k) => (
                    <option key={k} value={k}>
                      {label(titles[k])}
                    </option>
                  ))}
                </select>
              </label>
              {f.report !== "patients" && (
                <>
                  {(["from", "to"] as const).map((k) => (
                    <label key={k}>
                      {t("rp" + k)}
                      <input
                        type="date"
                        name={k}
                        value={f[k]}
                        onChange={(e) => update({ [k]: e.target.value })}
                      />
                    </label>
                  ))}
                  <div className="rp-actions">
                    {[
                      ["today", opt.today],
                      ["rpMonth", opt.today.slice(0, 8) + "01"],
                      ["rpYear", opt.today.slice(0, 4) + "-01-01"],
                    ].map(([k, from]) => (
                      <button
                        className={
                          f.from === from && f.to === opt.today
                            ? "selected"
                            : ""
                        }
                        key={k}
                        onClick={() => update({ from, to: opt.today })}
                      >
                        {t(k)}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {!dir && (
                <>
                  {(["doctor", "service"] as const).map((k) => (
                    <label key={k}>
                      {t(k)}
                      <select
                        name={k}
                        value={f[k]}
                        onChange={(e) => update({ [k]: +e.target.value })}
                      >
                        <option value="0">{t("rpAll")}</option>
                        {(k === "doctor" ? opt.doctors : opt.services).map(
                          (x) => (
                            <option key={x.id} value={x.id}>
                              {x.name}
                            </option>
                          ),
                        )}
                      </select>
                    </label>
                  ))}
                  <label>
                    {t("status")}
                    <select
                      name="status"
                      value={f.status}
                      onChange={(e) => update({ status: e.target.value })}
                    >
                      <option value="">{t("rpAll")}</option>
                      {choices.map((x) => (
                        <option key={x} value={x}>
                          {t(x)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {fin && (
                    <label>
                      {label(fields.paymentState)}
                      <select
                        name="state"
                        value={f.state}
                        onChange={(e) => update({ state: e.target.value })}
                      >
                        <option value="">{t("rpAll")}</option>
                        {["Paid", "Partial", "Unpaid"].map((x) => (
                          <option key={x} value={x}>
                            {t("rp" + x)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {patients.length > 0 &&
                    [
                      "visits",
                      "returning",
                      "procedures",
                      "payments",
                      "invoices",
                      "balances",
                      "appointments",
                    ].includes(f.report) && (
                      <label>
                        {t("patient")}
                        <select
                          name="patient"
                          value={f.patient}
                          onChange={(e) => update({ patient: +e.target.value })}
                        >
                          <option value="0">{t("rpAll")}</option>
                          {patients.map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.name} · {fileNumber(x.id)}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  {["payments", "methods"].includes(f.report) && (
                    <label>
                      {t("finMethod")}
                      <select
                        name="method"
                        value={f.method}
                        onChange={(e) => update({ method: +e.target.value })}
                      >
                        <option value="0">{t("rpAll")}</option>
                        {opt.methods.map((x) => (
                          <option key={x.id} value={x.id}>
                            {ar ? x.ar : x.en}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </>
              )}
            </div>
            {fin && !dir && <p>{t("rpNote")}</p>}
            {can && !all && sheet && (
              <details>
                <summary>
                  {t("rpColumns")} · {columns.length}/{sheet.columns.length}
                </summary>
                <div className="rp-checks">
                  {sheet.columns.map((k) => (
                    <label key={k}>
                      <input
                        type="checkbox"
                        checked={columns.includes(k)}
                        onChange={(e) =>
                          C(
                            e.target.checked
                              ? [...columns, k]
                              : columns.filter((x) => x !== k),
                          )
                        }
                      />
                      {label(fields[k])}
                    </label>
                  ))}
                </div>
              </details>
            )}
          </section>
          {busy && <p>{t("rpWait")}</p>}
          {sheet && (
            <section className="box">
              <div className="title">
                <h2>{label(titles[sheet.key])}</h2>
                {all && (
                  <select
                    aria-label={t("rpSheet")}
                    value={index}
                    onChange={(e) => {
                      I(+e.target.value);
                      P(0);
                    }}
                  >
                    {sheets.map((s, i) => (
                      <option value={i} key={s.key}>
                        {label(titles[s.key])}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {summary ? (
                <>
                  {[false, true].map((m) => (
                    <div className="rp-grid" key={String(m)}>
                      {sheet.columns
                        .filter(
                          (k) => k !== "period" && monetary.includes(k) === m,
                        )
                        .map((k) => (
                          <div key={k}>
                            <span>{label(fields[k])}</span>
                            <strong dir="ltr">
                              {display(k, sheet.rows[0][k])}
                            </strong>
                          </div>
                        ))}
                    </div>
                  ))}
                </>
              ) : (
                <>
                  <div className="scroll">
                    <table>
                      <thead>
                        <tr>
                          {sheet.columns.map((k) => (
                            <th key={k}>{label(fields[k])}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {sheet.rows
                          .slice(page * 30, page * 30 + 30)
                          .map((r, i) => (
                            <tr key={i}>
                              {sheet.columns.map((k) => (
                                <td key={k} dir="auto">
                                  {display(k, r[k])}
                                </td>
                              ))}
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="rp-actions">
                    <button
                      disabled={!page}
                      aria-label={t("rpPrev")}
                      onClick={() => P(page - 1)}
                    >
                      <ChevronLeft />
                    </button>
                    {sheet.rows.length
                      ? page * 30 +
                        1 +
                        " – " +
                        Math.min(page * 30 + 30, sheet.rows.length) +
                        " / " +
                        sheet.rows.length
                      : t("empty")}
                    <button
                      disabled={(page + 1) * 30 >= sheet.rows.length}
                      aria-label={t("rpNext")}
                      onClick={() => P(page + 1)}
                    >
                      <ChevronRight />
                    </button>
                  </div>
                </>
              )}
            </section>
          )}
        </fieldset>
      )}
    </div>
  );
}
