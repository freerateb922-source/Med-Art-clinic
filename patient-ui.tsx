import { useState, useEffect } from "react";
import {
  fields,
  core,
  options,
  personal,
  contact,
  reported,
  fileNumber,
} from "./registration.js";
type Props = {
  api: (url: string, data: object) => Promise<any>;
  t: (k: string) => string;
  open: (n: number) => void;
};
type Rules = { required: string[]; revision: number };
export function Registration({
  api,
  t,
  open,
  rules,
  today,
  intake,
  cancel,
}: Props & {
  rules: Rules;
  today: string;
  intake: boolean;
  cancel: () => void;
}) {
  const [review, R] = useState<any>(),
    [error, E] = useState(false),
    [busy, B] = useState(false);
  function row(k: string) {
    const required = core.includes(k) || rules.required.includes(k);
    return (
      <label key={k}>
        {t(k)}
        {required && <b> *</b>}
        {options[k] ? (
          <select name={k} required={required}>
            <option value="">—</option>
            {options[k].map((o) => (
              <option key={o} value={o}>
                {t(o)}
              </option>
            ))}
          </select>
        ) : reported.includes(k) ? (
          <textarea name={k} maxLength={500} rows={2} />
        ) : (
          <input
            name={k}
            maxLength={120}
            required={required}
            placeholder={k === "mobile" ? "+971 5X XXX XXXX" : undefined}
            type={
              k === "dob"
                ? "date"
                : k === "mobile"
                  ? "tel"
                  : k === "email"
                    ? "email"
                    : "text"
            }
            max={k === "dob" ? today : undefined}
            min={k === "dob" ? "1900-01-01" : undefined}
          />
        )}
      </label>
    );
  }
  return (
    <form
      className="patient-form"
      autoComplete="off"
      onChange={() => {
        R(undefined);
        E(false);
      }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || review?.blocked) return;
        const data = Object.fromEntries(new FormData(e.currentTarget));
        B(true);
        E(false);
        try {
          const result = await api("/api/patients/register", {
            fields: data,
            review: review?.matches.map((m: any) => m.id).join(","),
          });
          if (result.id) open(result.id);
          else R(result);
        } catch {
          E(true);
        } finally {
          B(false);
        }
      }}
    >
      <fieldset disabled={busy}>
        {[
          [t("personal"), personal],
          [t("contactInfo"), contact],
          [t("additional"), ["source"]],
          ...(intake ? [[t("reported"), reported]] : []),
        ].map(([title, keys]) => (
          <section className="box" key={String(title)}>
            <h2>{title}</h2>
            <div className="inputs">{(keys as string[]).map(row)}</div>
          </section>
        ))}
        {review && (
          <section className="box" role="alert">
            <strong>{t(review.blocked ? "found" : "possible")}</strong>
            {review.matches.map((m: any) => (
              <button type="button" key={m.id} onClick={() => open(m.id)}>
                {t("openRecord")} · {fileNumber(m.id)} · {m.name} · {m.mobile}
              </button>
            ))}
          </section>
        )}
        {error && <p role="alert">{t("checkFields")}</p>}
        <div className="patient-actions">
          <button type="button" onClick={cancel}>
            {t("cancel")}
          </button>
          {!review?.blocked && (
            <button className="primary" type="submit">
              {t(review ? "distinct" : "savePatient")}
            </button>
          )}
        </div>
      </fieldset>
    </form>
  );
}
export function Profile({
  api,
  t,
  n,
  back,
}: {
  api: Props["api"];
  t: Props["t"];
  n: number;
  back: () => void;
}) {
  const [d, set] = useState<any>(),
    [tab, T] = useState("overview");
  useEffect(() => {
    let alive = true;
    api("/api/patients/profile", { id: n })
      .then((r) => alive && set(r))
      .catch(() => alive && set(false));
    return () => {
      alive = false;
    };
  }, [n]);
  if (!d)
    return (
      <button onClick={back}>{t(d === false ? "error" : "loading")}</button>
    );
  const p = d.patient;
  return (
    <section className="box record">
      <div className="title">
        <h2>
          {p.name} · {fileNumber(n)}
        </h2>
        <button onClick={back}>{t("list")}</button>
      </div>
      <div className="tabs">
        {["overview", "visits", "appointments", "procedures", "followup"].map(
          (k) => (
            <button
              key={k}
              className={tab === k ? "selected" : ""}
              onClick={() => T(k)}
            >
              {t(k)} {d[k]?.length}
            </button>
          ),
        )}
      </div>
      {tab === "overview" ? (
        <dl className="inputs">
          {Object.entries({
            arabic: p.arabic,
            mobile: p.mobile,
            dob: p.dob,
            ...p.contact,
            registered: p.registered,
            registrar: p.registrar,
            ...p.reported,
          })
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k}>
                <dt>
                  {reported.includes(k) ? t("reported") + " · " : ""}
                  {t(k)}
                </dt>
                <dd dir="auto">{options[k] ? t(String(v)) : String(v)}</dd>
              </div>
            ))}
        </dl>
      ) : d[tab].length ? (
        d[tab].map((x: any) => (
          <div key={x.id} className="line">
            <strong dir="ltr">{x.stamp}</strong> {x.doctor} · {x.service}{" "}
            {x.fils &&
              "AED " +
                x.fils.padStart(3, "0").slice(0, -2) +
                "." +
                x.fils.padStart(3, "0").slice(-2)}
            <span className={"badge " + x.status}>{t(x.status)}</span>
          </div>
        ))
      ) : (
        <p>{t("empty")}</p>
      )}
    </section>
  );
}
export function Identity({ api, t, open }: Props) {
  const [value, V] = useState(""),
    [error, E] = useState("");
  return (
    <div className="patient-actions">
      <input
        type="search"
        autoComplete="off"
        placeholder={t("document")}
        aria-label={t("document")}
        value={value}
        onChange={(e) => {
          V(e.target.value);
          E("");
        }}
      />
      <button
        disabled={!value}
        onClick={async () => {
          try {
            const { id } = await api("/api/patients/identity", {
              document: value,
            });
            if (id) open(id);
            else E("empty");
          } catch {
            E("error");
          }
        }}
      >
        {t("lookup")}
      </button>
      {error && t(error)}
    </div>
  );
}
export function RulesPanel({
  api,
  t,
  rules,
  refresh,
}: {
  api: Props["api"];
  t: Props["t"];
  rules: Rules;
  refresh: () => Promise<void>;
}) {
  const [list, L] = useState(rules.required),
    [msg, M] = useState("");
  return (
    <section className="box">
      <h2>{t("rules")}</h2>
      <div className="inputs">
        {[...core, ...fields].map((k) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={core.includes(k) || list.includes(k)}
              disabled={core.includes(k)}
              onChange={(e) => {
                M("");
                L(
                  e.target.checked ? [...list, k] : list.filter((x) => x !== k),
                );
              }}
            />
            {t(k)}
          </label>
        ))}
      </div>
      <button
        className="primary"
        onClick={async () => {
          try {
            await api("/api/patients/rules", {
              revision: rules.revision,
              required: list,
            });
            M("saved");
            await refresh();
          } catch {
            M("error");
          }
        }}
      >
        {t("apply")}
      </button>
      <p role="status">{t(msg)}</p>
    </section>
  );
}
