import { useState as use, useEffect } from "react";
import { Plus, FileText, CheckCircle2 } from "lucide-react";
import { fileNumber } from "./registration.js";
type Field = { en: string; ar: string; required: boolean };
type Content = {
  en: string;
  ar: string;
  textEn: string;
  textAr: string;
  fields: Field[];
};
type Version = {
  id: number;
  template: number;
  version: number;
  content: Content;
  services: number[];
  medical: boolean;
  reviewed: boolean;
  live: boolean;
  retired: boolean;
};
type Visit = {
  visit: number;
  sid: number;
  stamp: string;
  name: string;
  doctor: string;
  service: string;
  serviceAr: string;
};
type Issued = {
  id: number;
  version: number;
  visit: number;
  title: string;
  arabic: string;
  number: number;
  signed: boolean;
  ref: string;
};
type Props = {
  ar: boolean;
  t: (k: string) => string;
  patients: { id: number; name: string }[];
  rights: string[];
  initial?: number;
  api: (path: string, data: object) => Promise<any>;
};
const blank: Content = { en: "", ar: "", textEn: "", textAr: "", fields: [] };
function saveFile(
  obj: { bytes: string; mime: string; ref: string },
  signed = false,
) {
  const url = URL.createObjectURL(
    new Blob([Uint8Array.from(atob(obj.bytes), (c) => c.charCodeAt(0))], {
      type: obj.mime,
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download =
    obj.ref + (signed ? "-signed" : "") + "." + obj.mime.split("/")[1];
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export function Forms({ ar, t, patients, rights, initial, api }: Props) {
  const has = (s: string) => rights.includes(s),
    manage = has("consent.manage"),
    read = has("consent.read") && has("patient.view"),
    design = manage || has("consent.approve") || has("consent.review");
  const [editor, T] = use(!read),
    [list, S] = use<{
      versions: Version[];
      services: { id: number; name: string; arabic: string }[];
    }>(),
    [draft, D] = use<Version | null>(),
    [fields, F] = use<Field[]>([]),
    [patient, P] = use(initial || 0),
    [record, R] = use<{ visits: Visit[]; issued: Issued[] }>(),
    [visit, V] = use(0),
    [version, I] = use(0),
    [busy, B] = use(false),
    [error, E] = use(false),
    [tick, N] = use(0),
    [scan, A] = use<Issued>(),
    [seen, M] = use(false);
  const post = (k: string, data: object = {}) => api("/api/consent/" + k, data);
  useEffect(() => {
    let alive = true;
    post("list")
      .then((x) => {
        if (alive) S(x);
      })
      .catch(() => {
        if (alive) E(true);
      });
    return () => {
      alive = false;
    };
  }, [tick]);
  useEffect(() => {
    let alive = true;
    R(undefined);
    V(0);
    I(0);
    A(undefined);
    M(false);
    if (patient && read)
      post("record", { patient })
        .then((x) => {
          if (alive) {
            R(x);
            V(x.visits[0]?.visit || 0);
          }
        })
        .catch(() => {
          if (alive) E(true);
        });
    return () => {
      alive = false;
    };
  }, [patient, tick]);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    E(false);
    B(true);
    try {
      await fn();
    } catch {
      E(true);
    } finally {
      B(false);
    }
  }
  const reload = () => {
    D(undefined);
    N((n) => n + 1);
    E(false);
  };
  const act = (k: string, data: object) =>
    run(async () => {
      await post(k, data);
      reload();
    });
  const edit = (v: Version | null) => {
    D(v);
    F(v?.content.fields || []);
    E(false);
  };
  const c = draft?.content || blank;
  const current = record?.visits.find((x) => x.visit === visit);
  const available =
    list?.versions.filter(
      (v) => v.live && current && v.services.includes(current.sid),
    ) || [];
  const chosen = available.find((v) => v.id === version) || available[0];
  const title = (v: Version) => (ar ? v.content.ar : v.content.en);
  const text = (k: string, value: string, rtl = false, large = false) => (
    <label>
      {t(k)}
      {large ? (
        <textarea
          dir={rtl ? "rtl" : "ltr"}
          name={k}
          defaultValue={value}
          rows={6}
          maxLength={6000}
          required
        />
      ) : (
        <input
          dir={rtl ? "rtl" : "ltr"}
          name={k}
          defaultValue={value}
          required
          maxLength={120}
        />
      )}
    </label>
  );
  return (
    <div className="consents">
      <div className="title">
        <span className="pill">{t("training")}</span>
        <button onClick={reload} disabled={busy}>
          {t("reload")}
        </button>
      </div>
      {read && design && (
        <div className="tabs">
          {[false, true].map((x) => (
            <button
              className={editor === x ? "selected" : ""}
              key={String(x)}
              onClick={() => {
                T(x);
                E(false);
              }}
            >
              {t(x ? "templates" : "forms")}
            </button>
          ))}
        </div>
      )}
      {error && <p role="alert">{t("consentError")}</p>}
      <fieldset disabled={busy}>
        {!list ? (
          <p>{t("loading")}</p>
        ) : editor ? (
          draft !== undefined ? (
            <form
              className="patient-form"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                act("draft", {
                  template: draft?.template,
                  base: draft?.version,
                  services: f.getAll("sid").map(Number),
                  content: {
                    ...Object.fromEntries(
                      ["en", "ar", "textEn", "textAr"].map((k) => [
                        k,
                        f.get(k),
                      ]),
                    ),
                    fields,
                  },
                });
              }}
            >
              <section className="box">
                <h2>{t(draft ? "nextVersion" : "newTemplate")}</h2>
                <div className="fields">
                  {text("en", c.en)}
                  {text("ar", c.ar, true)}
                  {text("textEn", c.textEn, false, true)}
                  {text("textAr", c.textAr, true, true)}
                </div>
                {fields.map((f, i) => (
                  <div className="calrow" key={i}>
                    {(["en", "ar"] as const).map((k) => (
                      <input
                        key={k}
                        placeholder={t(k)}
                        value={f[k]}
                        dir={k === "ar" ? "rtl" : "ltr"}
                        required
                        maxLength={120}
                        onChange={(e) =>
                          F(
                            fields.map((v, j) =>
                              j === i ? { ...v, [k]: e.target.value } : v,
                            ),
                          )
                        }
                      />
                    ))}
                    <label>
                      <input
                        type="checkbox"
                        checked={f.required}
                        onChange={(e) =>
                          F(
                            fields.map((v, j) =>
                              j === i
                                ? { ...v, required: e.target.checked }
                                : v,
                            ),
                          )
                        }
                      />
                      {t("required")}
                    </label>
                    <button
                      type="button"
                      onClick={() => F(fields.filter((_, j) => j !== i))}
                    >
                      {t("remove")}
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  disabled={fields.length >= 20}
                  onClick={() =>
                    F([...fields, { en: "", ar: "", required: false }])
                  }
                >
                  <Plus />
                  {t("field")}
                </button>
              </section>
              <section className="box">
                <h2>{t("services")}</h2>
                <div className="calrow">
                  {list.services.map((x) => (
                    <label key={x.id}>
                      <input
                        type="checkbox"
                        name="sid"
                        value={x.id}
                        defaultChecked={draft?.services.includes(x.id)}
                      />
                      {ar ? x.arabic || x.name : x.name}
                    </label>
                  ))}
                </div>
              </section>
              <div className="patient-actions">
                <button type="button" onClick={() => D(undefined)}>
                  {t("cancel")}
                </button>
                <button className="primary">{t("draft")}</button>
              </div>
            </form>
          ) : (
            <>
              <div className="title">
                <h2>{t("templates")}</h2>
                {manage && (
                  <button className="new-patient" onClick={() => edit(null)}>
                    <Plus />
                    {t("newTemplate")}
                  </button>
                )}
              </div>
              <p>{t("templateInfo")}</p>
              {list.versions.map((v) => {
                const latest =
                  list.versions.find((x) => x.template === v.template) === v;
                return (
                  <section className="box" key={v.id}>
                    <div className="title">
                      <strong>
                        {title(v)} · V{v.version}
                      </strong>
                      <span className="badge">
                        {t(v.live ? "live" : v.retired ? "retired" : "pending")}
                      </span>
                    </div>
                    <p>
                      {list.services
                        .filter((s) => v.services.includes(s.id))
                        .map((s) => (ar ? s.arabic || s.name : s.name))
                        .join(" · ")}
                    </p>
                    <details open={!manage && latest}>
                      <summary>{t("viewTemplate")}</summary>
                      <div className="fields">
                        <div dir="ltr">
                          {v.content.en}
                          <p>{v.content.textEn}</p>
                        </div>
                        <div dir="rtl">
                          {v.content.ar}
                          <p>{v.content.textAr}</p>
                        </div>
                      </div>
                      {v.content.fields.map((f, i) => (
                        <p key={i}>
                          {f.en} / {f.ar} {f.required && "*"}
                        </p>
                      ))}
                    </details>
                    <div className="calrow">
                      {v.medical && (
                        <span className="badge">
                          <CheckCircle2 />
                          {t("medical")}
                        </span>
                      )}
                      {v.reviewed && (
                        <span className="badge">
                          <CheckCircle2 />
                          {t("review")}
                        </span>
                      )}
                      {latest &&
                        !v.live &&
                        !v.retired &&
                        [
                          ["medical", has("consent.approve") && !v.medical],
                          ["review", has("consent.review") && !v.reviewed],
                          ["activate", manage && v.medical && v.reviewed],
                        ].map(
                          ([k, ok]) =>
                            ok && (
                              <button
                                className="primary"
                                key={String(k)}
                                onClick={() =>
                                  act(String(k), { version: v.id })
                                }
                              >
                                {t(String(k))}
                              </button>
                            ),
                        )}
                      <button
                        onClick={() =>
                          run(async () =>
                            saveFile(await post("sample", { version: v.id })),
                          )
                        }
                      >
                        {t("preview")}
                      </button>
                      {manage && latest && (
                        <button onClick={() => edit(v)}>
                          {t("nextVersion")}
                        </button>
                      )}
                      {manage && v.live && (
                        <button
                          onClick={() => act("retire", { version: v.id })}
                        >
                          {t("retire")}
                        </button>
                      )}
                    </div>
                  </section>
                );
              })}
            </>
          )
        ) : (
          <>
            <section className="box">
              <h2>{t("forms")}</h2>
              <div className="fields">
                <label>
                  {t("patient")}
                  <select
                    name="consent-patient"
                    value={patient}
                    onChange={(e) => {
                      R(undefined);
                      P(+e.target.value);
                      E(false);
                    }}
                  >
                    <option value={0}>{t("selectPatient")}</option>
                    {patients.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name} · {fileNumber(x.id)}
                      </option>
                    ))}
                  </select>
                </label>
                {record && (
                  <label>
                    {t("chooseVisit")}
                    <select
                      value={visit}
                      onChange={(e) => {
                        V(+e.target.value);
                        I(0);
                        M(false);
                      }}
                    >
                      {record.visits.map((x) => (
                        <option key={x.visit} value={x.visit}>
                          {x.stamp} · {x.doctor} · {x.service}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              {record && !current && <p>{t("noVisit")}</p>}
              {current && (
                <p>
                  {current.name} · {current.doctor} · {current.service} · #
                  {visit}
                </p>
              )}
            </section>
            {current && !chosen && <p>{t("noActive")}</p>}
            {chosen && has("consent.issue") && has("document.print") && (
              <section className="box">
                <div className="title">
                  <h2>{t("templates")}</h2>
                  <select
                    value={chosen.id}
                    onChange={(e) => {
                      I(+e.target.value);
                      M(false);
                    }}
                  >
                    {available.map((v) => (
                      <option value={v.id} key={v.id}>
                        {title(v)} · V{v.version}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="fields">
                  <p dir="ltr">{chosen.content.textEn}</p>
                  <p dir="rtl">{chosen.content.textAr}</p>
                </div>
                {record?.issued.some(
                  (x) => x.visit === visit && x.version === chosen.id,
                ) ? (
                  <p>{t("alreadyIssued")}</p>
                ) : (
                  <form
                    className="patient-form"
                    key={visit + "-" + chosen.id}
                    onChange={() => M(false)}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const values = new FormData(e.currentTarget).getAll(
                          "value",
                        ),
                        payload = {
                          values,
                          patient,
                          visit,
                          version: chosen.id,
                        };
                      if (
                        (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                          "value",
                        ) === "issue" &&
                        seen
                      )
                        act("issue", payload);
                      else
                        run(async () => {
                          saveFile(await post("preview", payload));
                          M(true);
                        });
                    }}
                  >
                    <div className="inputs">
                      {chosen.content.fields.map((f, i) => (
                        <label key={i}>
                          {ar ? f.ar : f.en}
                          {f.required && " *"}
                          <input
                            required={f.required}
                            name="value"
                            maxLength={300}
                          />
                        </label>
                      ))}
                    </div>
                    <div className="patient-actions">
                      <button value="preview">
                        <FileText />
                        {t("preview")}
                      </button>
                      <button
                        disabled={!seen}
                        value="issue"
                        className="primary"
                      >
                        {t("issue")}
                      </button>
                    </div>
                  </form>
                )}
              </section>
            )}
            {record && (
              <section className="box">
                <h2>{t("issued")}</h2>
                {!record.issued.length && <p>{t("empty")}</p>}
                {record.issued.map((x) => (
                  <div className="stored" key={x.id}>
                    <strong>
                      {ar ? x.arabic : x.title} · V{x.number} · #{x.visit}
                    </strong>
                    <em>{x.ref}</em>
                    <div className="calrow">
                      <span className="badge">
                        {t(x.signed ? "attached" : "unsigned")}
                      </span>
                      {has("document.print") && (
                        <button
                          onClick={() =>
                            run(async () =>
                              saveFile(
                                await post("pdf", { id: x.id, patient }),
                              ),
                            )
                          }
                        >
                          {t("downloadPdf")}
                        </button>
                      )}
                      {x.signed
                        ? has("consent.download") && (
                            <button
                              onClick={() =>
                                run(async () =>
                                  saveFile(
                                    await post("signed", { id: x.id, patient }),
                                    true,
                                  ),
                                )
                              }
                            >
                              {t("signed")}
                            </button>
                          )
                        : has("consent.upload") && (
                            <button onClick={() => A(x)}>{t("upload")}</button>
                          )}
                    </div>
                    {scan?.id === x.id && (
                      <form
                        className="patient-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const file = new FormData(e.currentTarget).get(
                            "file",
                          ) as File;
                          run(async () => {
                            if (file.size > 5242880) throw Error();
                            const raw = await new Promise<string>((ok, no) => {
                              const r = new FileReader();
                              r.onerror = no;
                              r.onload = () =>
                                ok(String(r.result).split(",")[1]);
                              r.readAsDataURL(file);
                            });
                            await post("upload", {
                              ref: x.ref,
                              patient,
                              id: x.id,
                              bytes: raw,
                            });
                            reload();
                          });
                        }}
                      >
                        <p>{t("signatureHelp")}</p>
                        <input
                          name="file"
                          type="file"
                          required
                          accept="application/pdf,image/jpeg,image/png"
                        />
                        <div className="calrow">
                          <button type="button" onClick={() => A(undefined)}>
                            {t("cancel")}
                          </button>
                          <button className="primary">{t("saveScan")}</button>
                        </div>
                      </form>
                    )}
                  </div>
                ))}
              </section>
            )}
          </>
        )}
      </fieldset>
    </div>
  );
}
