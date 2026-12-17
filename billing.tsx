import { useState, useEffect, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import { Printer, RefreshCw, Wallet } from "lucide-react";
import { fileNumber } from "./registration.js";
type Visit = {
  visit: number;
  patient: number;
  name: string;
  doctor: string;
  service: string;
  stamp: string;
  price: string;
  invoice: number | null;
  agreed: string;
  discount: string;
  issued: string;
  employee: string;
};
type Entry = {
  invoice: number;
  id: number;
  amount: string;
  original: number | null;
  stamp: string;
  method: number;
  kind: string;
  employee: string;
};
type Method = { id: number; en: string; ar: string; active: boolean };
type Data = { rows: Visit[]; methods: Method[]; entries: Entry[] };
const decimal = (x: number) =>
  Math.trunc(x / 100) + "." + String(x % 100).padStart(2, "0");
const cash = (x: number) =>
  "AED " + decimal(x).replace(/\B(?=(\d{3})+\.)/g, ",");
const sum = (a: Entry[]) => a.reduce((n, x) => n + Number(x.amount), 0);
export function Billing({
  api,
  ar,
  t,
  initial,
  rights,
  logo,
}: {
  api: (p: string, data: object) => Promise<any>;
  ar: boolean;
  t: (s: string) => string;
  initial: number;
  rights: string[];
  logo: ReactNode;
}) {
  const [data, set] = useState<Data>(),
    [visit, V] = useState(0),
    [filter, F] = useState(""),
    [selected, M] = useState("payment"),
    [error, E] = useState(false),
    [busy, B] = useState(false),
    [methods, H] = useState(false),
    [doc, D] = useState<ReactNode>();
  const has = (k: string) => rights.includes("finance." + k);
  const post = (k: string, b: object = {}) => api("/api/finance/" + k, b);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    B(true);
    E(false);
    try {
      await fn();
    } catch {
      E(true);
    } finally {
      B(false);
    }
  }
  async function refresh() {
    set(await post("list"));
  }
  useEffect(() => {
    void run(refresh);
  }, []);
  const rows =
    data?.rows.filter(
      (r) =>
        (!initial || r.patient === initial) &&
        [
          r.name,
          r.service,
          fileNumber(r.patient),
          r.invoice ? "INV-" + r.invoice : "",
        ]
          .join(" ")
          .toLowerCase()
          .includes(filter.toLowerCase()),
    ) || [];
  const r = rows.find((x) => x.visit === visit) || rows[0];
  const entries = data?.entries.filter((x) => x.invoice === r?.invoice) || [];
  const incoming = entries.filter((x) => !x.original),
    refunds = entries.filter((x) => x.original);
  const net = sum(incoming) - sum(refunds),
    total = Number(r?.agreed) - Number(r?.discount),
    due = total - net;
  const remaining = (x: Entry) =>
    Number(x.amount) - sum(refunds.filter((y) => y.original === x.id));
  const available = incoming.filter((x) => remaining(x) > 0);
  const mode =
    (!has("collect") || due === 0 || selected === "refund") &&
    has("refund") &&
    available.length
      ? "refund"
      : selected === "deposit"
        ? "deposit"
        : "payment";
  const method = (id: number) =>
    data?.methods.find((x) => x.id === id)?.[ar ? "ar" : "en"];
  const key = r && {
    visit: r.visit,
    patient: r.patient,
    invoice: r.invoice,
    revision: entries.length,
  };
  const save = (k: string, b: object) =>
    run(async () => {
      await post(k, b);
      await refresh();
      M("payment");
    });
  const print = (entry?: Entry) =>
    run(async () => {
      await post("print", { ...key, transaction: entry?.id });
      flushSync(() =>
        D(
          <article className="bill-print">
            {logo}
            <h1>
              {t(entry ? "finReceipt" : "finInvoice")}{" "}
              {entry ? "TX-" + entry.id : "INV-" + r.invoice}
            </h1>
            <p>{t("finTraining")}</p>
            <hr />
            <h2>
              {r.name} · {fileNumber(r.patient)}
            </h2>
            <p>
              {r.doctor} · {r.service} · {r.stamp}
            </p>
            <p>
              INV-{r.invoice} · {entry?.stamp || r.issued} ·{" "}
              {entry?.employee || r.employee}
            </p>
            {entry ? (
              <h2>
                {t("fin" + entry.kind)} · {cash(+entry.amount)} ·{" "}
                {method(entry.method)}{" "}
                {entry.original && " · TX-" + entry.original}
              </h2>
            ) : (
              <>
                <p>
                  {t("finAgreed")} {cash(+r.agreed)} · {t("finDiscount")}{" "}
                  {cash(+r.discount)}
                </p>
                <h2>
                  {t("finTotal")} {cash(total)}
                </h2>
              </>
            )}
          </article>,
        ),
      );
      await document.fonts.ready;
      await Promise.all(
        [...document.querySelectorAll<HTMLImageElement>(".bill-print img")].map(
          (img) => img.decode(),
        ),
      );
      window.print();
      D(null);
    });
  const amount = (name: string, label: string, value = "") => (
    <label>
      {t(label)}
      <input
        required
        name={name}
        inputMode="decimal"
        dir="ltr"
        defaultValue={value}
        placeholder="0.00"
        pattern="[0-9]{1,8}([.][0-9]{1,2})?"
      />
    </label>
  );
  return (
    <div className="billing">
      {doc && createPortal(doc, document.body)}
      <div className="title">
        <span className="badge">{t("finTraining")}</span>
        {has("methods") && (
          <button onClick={() => H(!methods)}>
            {t(methods ? "billing" : "finMethods")}
          </button>
        )}
        <button disabled={busy} onClick={() => run(refresh)}>
          <RefreshCw />
          {t("reload")}
        </button>
      </div>
      {error && <p role="alert">{t("finError")}</p>}
      <fieldset disabled={busy}>
        {methods ? (
          <section className="box">
            <h2>{t("finMethods")}</h2>
            {data?.methods.map((x) => (
              <label key={x.id}>
                <input
                  type="checkbox"
                  checked={x.active}
                  onChange={() =>
                    save("method", { id: x.id, active: !x.active })
                  }
                />
                {x.en} · {x.ar}
              </label>
            ))}
            <form
              key={data?.methods.length}
              onSubmit={(e) => {
                e.preventDefault();
                save(
                  "method",
                  Object.fromEntries(new FormData(e.currentTarget)),
                );
              }}
            >
              <label>
                English
                <input required name="en" maxLength={40} />
              </label>
              <label>
                العربية
                <input required name="ar" maxLength={40} />
              </label>
              <button className="primary">{t("finAdd")}</button>
            </form>
          </section>
        ) : (
          <>
            <section className="box">
              <div className="fin-select">
                <label>
                  {t("finFind")}
                  <input
                    type="search"
                    value={filter}
                    onChange={(e) => {
                      F(e.target.value);
                      V(0);
                      M("payment");
                    }}
                  />
                </label>
                <label>
                  {t("finVisit")}
                  <select
                    value={r?.visit || ""}
                    onChange={(e) => {
                      V(+e.target.value);
                      M("payment");
                    }}
                  >
                    {rows.map((x) => (
                      <option key={x.visit} value={x.visit}>
                        {x.name} · {x.stamp} · {x.service} ·{" "}
                        {x.invoice ? "INV-" + x.invoice : t("finNew")}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {r ? (
                <p>
                  {fileNumber(r.patient)} · {r.doctor} · {r.service} · #
                  {r.visit}
                </p>
              ) : (
                <p>{t("finNone")}</p>
              )}
            </section>
            {r &&
              (r.invoice ? (
                <>
                  <section className="box">
                    <div className="title">
                      <h2>
                        INV-{r.invoice} · {r.name}
                      </h2>
                      {has("print") && (
                        <button onClick={() => print()}>
                          <Printer />
                          {t("finInvoice")}
                        </button>
                      )}
                    </div>
                    <p>
                      {r.issued} · {r.employee} · {t("finAgreed")}{" "}
                      {cash(+r.agreed)} · {t("finDiscount")} {cash(+r.discount)}
                    </p>
                    <div className="fin-grid">
                      {[
                        ["finTotal", total],
                        ["finReceived", sum(incoming)],
                        ["finRefunded", sum(refunds)],
                        ["finBalance", due],
                      ].map(([k, n]) => (
                        <div key={k}>
                          <span>{t(String(k))}</span>
                          <strong dir="ltr">{cash(+n)}</strong>
                        </div>
                      ))}
                    </div>
                    {((has("collect") && due > 0) ||
                      (has("refund") && available.length > 0)) && (
                      <form
                        key={[r.visit, mode, entries.length].join("-")}
                        onSubmit={(e) => {
                          e.preventDefault();
                          const f = new FormData(e.currentTarget);
                          if (
                            mode === "refund" &&
                            !window.confirm(
                              t("finConfirm") +
                                " " +
                                f.get("amount") +
                                " AED · TX-" +
                                f.get("original"),
                            )
                          )
                            return;
                          save(mode, {
                            ...key,
                            amount: f.get("amount"),
                            method: Number(f.get("method")),
                            original: Number(f.get("original")),
                          });
                        }}
                      >
                        <label>
                          {t("finType")}
                          <select
                            name="kind"
                            value={mode}
                            onChange={(e) => M(e.target.value)}
                          >
                            {has("collect") && (
                              <>
                                <option value="payment">
                                  {t("finpayment")}
                                </option>
                                <option value="deposit">
                                  {t("findeposit")}
                                </option>
                              </>
                            )}
                            {has("refund") && available.length > 0 && (
                              <option value="refund">{t("finrefund")}</option>
                            )}
                          </select>
                        </label>
                        {mode === "refund" ? (
                          <label>
                            {t("finSource")}
                            <select name="original" required>
                              {available.map((x) => (
                                <option key={x.id} value={x.id}>
                                  TX-{x.id} · {cash(remaining(x))}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : (
                          <label>
                            {t("finMethod")}
                            <select required name="method">
                              {data?.methods
                                .filter((x) => x.active)
                                .map((x) => (
                                  <option key={x.id} value={x.id}>
                                    {method(x.id)}
                                  </option>
                                ))}
                            </select>
                          </label>
                        )}
                        {amount("amount", "finAmount")}
                        <button
                          className="primary"
                          disabled={
                            mode !== "refund" && (!due || !has("collect"))
                          }
                        >
                          <Wallet />
                          {t(mode === "refund" ? "finReturn" : "finPost")}
                        </button>
                      </form>
                    )}
                  </section>
                  <section className="box">
                    <div className="title">
                      <h2>{t("finHistory")}</h2>
                      <b>
                        {t("finNet")} {cash(net)}
                      </b>
                    </div>
                    <div className="scroll">
                      <table>
                        <thead>
                          <tr>
                            {[
                              "finRef",
                              "finDate",
                              "finType",
                              "finMethod",
                              "finStaff",
                              "finAmount",
                              "finReceipt",
                            ].map((k) => (
                              <th key={k}>{t(k)}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {entries.map((x) => (
                            <tr key={x.id}>
                              <td>TX-{x.id}</td>
                              <td>{x.stamp}</td>
                              <td>
                                {t("fin" + x.kind)}{" "}
                                {x.original && " · TX-" + x.original}
                              </td>
                              <td>{method(x.method)}</td>
                              <td>{x.employee}</td>
                              <td dir="ltr">
                                {x.original ? "− " : ""}
                                {cash(+x.amount)}
                              </td>
                              <td>
                                {has("print") && (
                                  <button
                                    aria-label={t("finReceipt")}
                                    onClick={() => print(x)}
                                  >
                                    <Printer />
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </>
              ) : (
                has("invoice") && (
                  <section className="box">
                    <h2>{t("finNew")}</h2>
                    <p>
                      {r.name} · {t("finPrice")} {cash(+r.price)}
                    </p>
                    <form
                      key={r.visit}
                      onSubmit={(e) => {
                        e.preventDefault();
                        save("invoice", {
                          ...key,
                          ...Object.fromEntries(new FormData(e.currentTarget)),
                        });
                      }}
                    >
                      {amount("agreed", "finAgreed", decimal(+r.price))}
                      {amount("discount", "finDiscount", "0.00")}
                      <button className="primary">{t("finIssue")}</button>
                    </form>
                  </section>
                )
              ))}
          </>
        )}
      </fieldset>
    </div>
  );
}
