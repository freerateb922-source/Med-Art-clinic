import { Backup } from "./backup-ui.js";
import { Staff } from "./staff-ui.js";
import { useEffect, useState as use } from "react";
import { Plus, PenLine, Search, X, CalendarDays } from "lucide-react";
type Item = {
  id: number;
  name: string;
  arabic: string;
  active: boolean;
  specialty?: number;
  category?: number;
  duration?: number;
  fils?: string;
  description?: string;
  photo?: string;
};
type Tab =
  | "doctors"
  | "services"
  | "categories"
  | "specialties"
  | "leave"
  | "audit"
  | "staff"
  | "accessRoles"
  | "accessHistory"
  | "backup";
type Data = Record<
  "doctors" | "services" | "categories" | "specialties",
  Item[]
> & {
  revision: number;
  eligible: { doctor: number; service: number }[];
  shifts: { doctor: number; weekday: number; opens: number; closes: number }[];
  leave: { doctor: number; day: string }[];
  history: { service: number; stamp: string; name: string; fils: string }[];
};
type Props = {
  api: (url: string, data?: object) => Promise<any>;
  ar: boolean;
  t: (key: string) => string;
  rights: string[];
  today: string;
  refresh: () => Promise<void>;
  timeline?: (id: number) => void;
};
const money = (s: string) =>
  s.padStart(3, "0").slice(0, -2) + "." + s.padStart(3, "0").slice(-2);
export function Catalog({
  api,
  t,
  ar,
  rights,
  today,
  refresh,
  timeline,
}: Props) {
  const allowed = rights.includes("catalog.manage"),
    pricing = rights.includes("price.manage");
  const [tab, T] = use<Tab>(
      allowed
        ? "doctors"
        : rights.includes("users.manage")
          ? "staff"
          : rights.includes("backup.view")
            ? "backup"
            : "audit",
    ),
    [data, S] = use<Data>(),
    [edit, A] = use<Partial<Item>>(),
    [msg, M] = use(""),
    [busy, B] = use(false),
    [search, Q] = use(""),
    [logs, L] = use<any[]>([]),
    [upload, U] = use<string | null>();
  async function load() {
    try {
      if (allowed) S(await api("/api/catalog/list", {}));
    } catch {
      M("error");
    }
  }
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    if (tab === "audit")
      api("/api/audit")
        .then(L)
        .catch(() => M("error"));
  }, [tab]);
  function select(k: Tab) {
    T(k);
    A(undefined);
    M("");
    U(undefined);
    Q("");
  }
  function start(x: Partial<Item>) {
    A(x);
    M("");
    U(undefined);
    document.querySelector("main")?.scrollTo(0, 0);
  }
  const tabs: Tab[] = [];
  if (allowed) tabs.push("doctors", "services", "specialties", "categories");
  if (allowed && rights.includes("schedule.manage")) tabs.push("leave");
  if (rights.includes("users.manage")) {
    tabs.push("staff", "accessRoles");
    if (rights.includes("roles.manage") || rights.includes("audit.view"))
      tabs.push("accessHistory");
  }
  if (rights.includes("backup.view")) tabs.push("backup");
  if (rights.includes("audit.view")) tabs.push("audit");
  const nav = (
    <div className="tabs">
      {tabs.map((k) => (
        <button
          key={k}
          disabled={busy}
          className={tab === k ? "selected" : ""}
          onClick={() => select(k)}
        >
          {t(k)}
        </button>
      ))}
    </div>
  );
  const notice = msg && (
    <div role={msg === "saved" ? "status" : "alert"}>
      {t(msg)}
      {["error", "staleCatalog"].includes(msg) && (
        <button
          onClick={() => {
            select(tab);
            load();
          }}
        >
          {t("reload")}
        </button>
      )}
    </div>
  );
  if (tab === "backup")
    return (
      <>
        {nav}
        <Backup api={api} t={t} rights={rights} />
      </>
    );
  if (tab === "staff" || tab === "accessRoles" || tab === "accessHistory")
    return (
      <>
        {nav}
        <Staff key={tab} api={api} t={t} rights={rights} tab={tab} />
      </>
    );
  if (tab === "audit")
    return (
      <>
        {nav}
        {notice}
        <section className="box">
          {logs.map((r, i) => (
            <p key={i} className="line">
              {new Date(r.at).toLocaleString(ar ? "ar-AE" : "en-GB", {
                timeZone: "Asia/Dubai",
              })}{" "}
              · {r.name} · {t(r.event.split(" ")[0])}{" "}
              {r.event.split(" ").slice(1).join(" ")}
            </p>
          ))}
        </section>
      </>
    );
  if (!data) return <>{notice || t("loading")}</>;
  const dr = tab === "doctors",
    svc = tab === "services",
    leave = tab === "leave";
  const title = dr ? "addDoc" : svc ? "addSvc" : "addItem";
  const label = (r?: Item) => (r ? (ar && r.arabic) || r.name : t("general"));
  const name = (xs: Item[], id?: number) => label(xs.find((x) => x.id === id));
  const items =
    tab === "leave"
      ? []
      : data[tab].filter((x) =>
          (x.name + " " + (x.arabic || ""))
            .toLowerCase()
            .includes(search.toLowerCase().trim()),
        );
  const links = (id?: number) =>
    data.eligible
      .filter((x) => (dr ? x.doctor : x.service) === id)
      .map((x) => (dr ? x.service : x.doctor));
  const related = dr ? data.services : data.doctors;
  const photo = (x: Partial<Item>) =>
    x.photo
      ? "data:image/jpeg;base64," + x.photo.replace(/\s/g, "")
      : undefined;
  const shifts = (id?: number) => data.shifts.filter((x) => x.doctor === id);
  const leaveRanges: { doctor: number; from: string; to: string }[] = [];
  for (const x of data.leave
    .slice()
    .sort((a, b) => a.doctor - b.doctor || a.day.localeCompare(b.day))) {
    const last = leaveRanges.at(-1);
    if (
      last &&
      last.doctor === x.doctor &&
      Date.parse(x.day) - Date.parse(last.to) === 86400000 &&
      Date.parse(x.day) - Date.parse(last.from) <= 365 * 86400000
    )
      last.to = x.day;
    else leaveRanges.push({ doctor: x.doctor, from: x.day, to: x.day });
  }
  async function save(values: object) {
    B(true);
    M("");
    try {
      await api("/api/catalog/save", {
        kind: tab,
        revision: data!.revision,
        ...values,
      });
      A(undefined);
      U(undefined);
      M("saved");
      Q("");
      await load();
      await refresh();
    } catch (e: any) {
      M(e.message === "existing" ? "catalogConflict" : e.message || "error");
    } finally {
      B(false);
    }
  }
  const options = (xs: Item[], current?: number) =>
    xs
      .filter((x) => x.active || x.id === current)
      .map((x) => (
        <option key={x.id} value={x.id}>
          {label(x)}
        </option>
      ));
  return (
    <div className="catalog">
      {nav}
      {notice}
      {leave ? (
        <>
          <form
            className="patient-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              save({
                id: Number(f.get("id")),
                from: f.get("from"),
                to: f.get("to"),
                restore: false,
              });
            }}
          >
            <section className="box">
              <h2>{t("vacation")}</h2>
              <div className="inputs">
                <label>
                  {t("doctor")}
                  <select name="id" required>
                    {options(data.doctors)}
                  </select>
                </label>
                <label>
                  {t("startDay")}
                  <input type="date" required name="from" min={today} />
                </label>
                <label>
                  {t("lastDay")}
                  <input type="date" required name="to" min={today} />
                </label>
              </div>
              <p>{t("leaveNote")}</p>
              <button className="primary" disabled={busy}>
                {t("vacation")}
              </button>
            </section>
          </form>
          <section className="box">
            <h2>{t("leave")}</h2>
            {!leaveRanges.length && <p>{t("empty")}</p>}
            {leaveRanges.map((r) => (
              <div key={r.doctor + r.from} className="line">
                <strong>{name(data.doctors, r.doctor)}</strong>
                <span dir="ltr">
                  {r.from} – {r.to}
                </span>
                <button
                  disabled={busy}
                  onClick={() =>
                    save({
                      id: r.doctor,
                      from: r.from,
                      to: r.to,
                      restore: true,
                    })
                  }
                >
                  {t("restore")}
                </button>
              </div>
            ))}
          </section>
        </>
      ) : edit ? (
        <form
          className="patient-form"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            save({
              id: edit.id,
              name: f.get("name"),
              arabic: f.get("arabic"),
              active: f.has("active"),
              specialty: Number(f.get("specialty")) || null,
              category: Number(f.get("category")) || null,
              links: f.getAll("links").map(Number),
              description: f.get("description"),
              duration: Number(f.get("duration")),
              price: f.get("price"),
              upload,
            });
          }}
        >
          <fieldset disabled={busy}>
            <section className="box">
              <div className="title">
                <h2>
                  {edit.id
                    ? t("editItem") + " · " + label(edit as Item)
                    : t(title) + " · " + t(tab)}
                </h2>
                <button
                  type="button"
                  aria-label={t("close")}
                  onClick={() => select(tab)}
                >
                  <X />
                </button>
              </div>
              <div className="inputs">
                <label>
                  {t("englishName")} *
                  <input
                    name="name"
                    required
                    maxLength={100}
                    defaultValue={edit.name}
                  />
                </label>
                <label>
                  {t("arabicName")}
                  {!dr && " *"}
                  <input
                    name="arabic"
                    dir="rtl"
                    required={!dr}
                    maxLength={100}
                    defaultValue={edit.arabic || ""}
                  />
                </label>
                {(dr || svc) && (
                  <label>
                    {t("specialty")}
                    <select
                      name="specialty"
                      defaultValue={edit.specialty || ""}
                    >
                      <option value="">{t("general")}</option>
                      {options(data.specialties, edit.specialty)}
                    </select>
                  </label>
                )}
                {svc && (
                  <>
                    <label>
                      {t("category")} *
                      <select
                        required
                        name="category"
                        defaultValue={edit.category || ""}
                      >
                        <option value="">—</option>
                        {options(data.categories, edit.category)}
                      </select>
                    </label>
                    <label>
                      {t("price")} *
                      <input
                        name="price"
                        required
                        inputMode="decimal"
                        pattern="[0-9]{1,9}([.][0-9]{1,2})?"
                        defaultValue={edit.fils ? money(edit.fils) : ""}
                      />
                    </label>
                    <label>
                      {t("duration")} *
                      <input
                        name="duration"
                        type="number"
                        required
                        min={5}
                        max={480}
                        defaultValue={edit.duration || 30}
                      />
                    </label>
                    <label>
                      {t("description")}
                      <input
                        name="description"
                        maxLength={500}
                        defaultValue={edit.description || ""}
                      />
                    </label>
                  </>
                )}
                {dr && (
                  <label>
                    {t("portrait")}
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        e.target.value = "";
                        if (
                          f.size > 2097152 ||
                          !["image/png", "image/jpeg"].includes(f.type)
                        ) {
                          M("invalidCatalog");
                          return;
                        }
                        const r = new FileReader();
                        B(true);
                        r.onload = () => {
                          U(String(r.result));
                          M("");
                        };
                        r.onerror = () => M("error");
                        r.onloadend = () => B(false);
                        r.readAsDataURL(f);
                      }}
                    />
                  </label>
                )}
              </div>
              {dr && (upload === undefined ? photo(edit) : upload) && (
                <div className="calrow">
                  <img
                    className="portrait"
                    alt=""
                    src={upload || photo(edit)}
                  />
                  <button type="button" onClick={() => U(null)}>
                    {t("removePhoto")}
                  </button>
                </div>
              )}
              <label className="flag">
                <input
                  name="active"
                  type="checkbox"
                  defaultChecked={edit.active ?? true}
                />
                {t("enabled")}
              </label>
            </section>
            {(dr || svc) && (
              <section className="box">
                <h2>{t(dr ? "assignedSvc" : "assigned")}</h2>
                <div className="choices">
                  {related.map((x) => (
                    <label key={x.id} className="flag">
                      <input
                        type="checkbox"
                        name="links"
                        value={x.id}
                        defaultChecked={links(edit.id).includes(x.id)}
                      />
                      {label(x)} {!x.active && t("disabledItem")}
                    </label>
                  ))}
                </div>
              </section>
            )}
            {svc && edit.id && (
              <details className="box">
                <summary>{t("prices")}</summary>
                {data.history
                  .filter((x) => x.service === edit.id)
                  .map((x, i) => (
                    <div key={i} className="line">
                      {x.stamp} · {x.name || "—"}
                      <strong>{money(x.fils)}</strong>
                    </div>
                  ))}
              </details>
            )}
            <div className="patient-actions">
              <button type="button" onClick={() => select(tab)}>
                {t("cancel")}
              </button>
              <button type="submit" className="primary">
                {t("apply")}
              </button>
            </div>
          </fieldset>
        </form>
      ) : (
        <section className="box">
          <div className="title">
            <h2>
              {t(tab)} <b>{items.length}</b>
            </h2>
            {(!svc || pricing) && (
              <button className="new-patient" onClick={() => start({})}>
                <Plus />
                {t(title)}
              </button>
            )}
          </div>
          <div className="search">
            <Search />
            <input
              type="search"
              aria-label={t("findItem")}
              placeholder={t("findItem")}
              value={search}
              onChange={(e) => Q(e.target.value)}
            />
          </div>
          {items.map((x) => (
            <div key={x.id} className="catalog-item">
              {dr &&
                (x.photo ? (
                  <img className="portrait" alt="" src={photo(x)} />
                ) : (
                  <b className="avatar">
                    {x.name
                      .split(" ")
                      .slice(0, 2)
                      .map((n) => n[0])
                      .join("")}
                  </b>
                ))}
              <div className="item-title">
                <strong>{label(x)}</strong>
                <em>
                  {dr
                    ? name(data.specialties, x.specialty)
                    : svc
                      ? name(data.categories, x.category)
                      : ar
                        ? x.name
                        : x.arabic}
                </em>
              </div>
              {dr && (
                <div className="item-title">
                  {links(x.id).length} {t("services")}
                  <em>
                    {shifts(x.id).length
                      ? shifts(x.id).length + " / 7 · " + t("availableDays")
                      : t("noShift")}
                  </em>
                </div>
              )}
              {svc && (
                <div className="item-title">
                  <strong>
                    {x.fils ? "AED " + money(x.fils) : t("noPrice")}
                  </strong>
                  <em>
                    {x.duration} {t("minutes")} · {links(x.id).length}{" "}
                    {t("doctors")}
                  </em>
                </div>
              )}
              <span className={"badge " + (x.active ? "" : "cancelled")}>
                {t(x.active ? "enabled" : "disabledItem")}
              </span>
              {dr &&
                timeline &&
                x.active &&
                rights.includes("schedule.manage") && (
                  <button
                    title={t("hours")}
                    aria-label={t("hours") + " " + label(x)}
                    onClick={() => timeline(x.id)}
                  >
                    <CalendarDays />
                  </button>
                )}
              {(!svc || pricing) && (
                <button
                  aria-label={t("editItem") + " " + label(x)}
                  onClick={() => start(x)}
                >
                  <PenLine />
                  {t("editItem")}
                </button>
              )}
            </div>
          ))}
          {!items.length && <p>{t("empty")}</p>}
        </section>
      )}
    </div>
  );
}
