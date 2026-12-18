import { Reports } from "./report-view.js";
import { Billing } from "./billing.js";
import { Forms } from "./forms.js";
import { Catalog } from "./catalog-ui.js";
import { Timeline } from "./timeline.js";
import { Registration, Profile, Identity, RulesPanel } from "./patient-ui.js";
import { phone } from "./registration.js";
import { Brand, Editor } from "./settings.js";
import { empty, type Snapshot } from "./preferences.js";
import React, { useEffect, useState as state } from "react";
import { createRoot } from "react-dom/client";
import {
  House,
  Users,
  CalendarDays,
  CalendarCheck,
  Clock3,
  Stethoscope,
  Scissors,
  FileSignature,
  Wallet,
  ChartColumn,
  Settings,
  ShieldCheck,
  Moon,
  Sun,
  LogOut,
  Languages,
  Search,
  ChevronDown,
  ChevronRight,
  CalendarX,
  UserRoundCheck,
  UserRoundClock,
  CircleCheck,
  UserRoundX,
  CalendarPlus,
  Menu,
  X,
  ArrowRight,
  Activity,
  CalendarRange,
  Dot,
} from "lucide-react";
import { labels } from "./labels.js";
const nav = {
  dashboard: House,
  patients: Users,
  appointments: CalendarDays,
  timeline: CalendarRange,
  doctors: Stethoscope,
  operations: Scissors,
  forms: FileSignature,
  billing: Wallet,
  reports: ChartColumn,
  admin: ShieldCheck,
  settings: Settings,
};
const cards = {
  total: Users,
  appointments: CalendarDays,
  confirmed: CalendarCheck,
  arrived: UserRoundCheck,
  waiting: UserRoundClock,
  progress: Clock3,
  completed: CircleCheck,
  cancelled: CalendarX,
  absent: UserRoundX,
  followup: CalendarPlus,
};
const id = (n: number) => "MA-P-" + String(n).padStart(6, "0");
type Row = {
  revision?: number;
  arabic?: string;
  id: number;
  name: string;
  mobile?: string;
  patient?: number;
  doctor?: string;
  service?: string;
  status?: string;
  minutes?: number;
  time?: string;
  followup?: boolean;
};
type Board = {
  limited?: boolean;
  job: string;
  rules: { required: string[]; revision: number };
  patients: Row[];
  appointments: Row[];
  procedures: Row[];
  today: string;
  name: string;
  prefs: Snapshot;
  csrf: string;
  rights: string[];
};
function App() {
  const [customLogin, custom] = state(false);
  const [formPatient, formFor] = state(0);
  const [launch, launchSet] = state<{
    id?: number;
    patient?: number;
    hours?: number;
  }>({});
  function calendar(
    seed: { id?: number; patient?: number; hours?: number } = {},
  ) {
    go("timeline");
    launchSet(seed);
  }
  const [patient, choose] = state(0);
  function open(n: number) {
    choose(n);
    go("profile");
  }
  const [ar, lang] = state(localStorage.lang === "ar"),
    [dark, mode] = state(localStorage.theme === "dark"),
    [demo, setDemo] = state<boolean>(),
    [guest, setGuest] = state(false),
    [b, set] = state<Board>(),
    [page, P] = state("dashboard"),
    [err, E] = state(""),
    [query, Q] = state(""),
    [filter, F] = state(""),
    [panel, H] = state(""),
    [logs, L] = state<any[]>([]),
    [ready, R] = state(false),
    [busy, B] = state(false);
  const [pub, publish] = state(empty);
  const settings = b?.prefs || pub;
  const c = settings.config;
  const logo = <Brand ar={ar} data={settings} />;
  const t = (k: string) => labels[k]?.split("|")[+ar] || k;
  const root = document.documentElement;
  root.dir = ar ? "rtl" : "ltr";
  root.lang = ar ? "ar" : "en";
  root.dataset.theme = dark ? "dark" : "light";
  document.title = ar ? c.nameAr : c.nameEn;
  for (const [k, v] of Object.entries({
    green: dark ? "" : c.primary,
    accent: dark ? "" : c.secondary,
    paper: dark ? "" : c.paper,
    card: dark ? c.surface : "",
    rail: dark ? "" : c.primary,
    secondary: c.secondary,
  }))
    root.style.setProperty("--" + k, v);
  const credit = (
    <small dir="ltr">
      {t("brand")} <strong>{t("company")}</strong>
    </small>
  );
  const toggle = (
    <>
      <button
        onClick={() => {
          localStorage.lang = ar ? "en" : "ar";
          lang(!ar);
        }}
      >
        <Languages />
        {t("language")}
      </button>
      <button
        onClick={() => {
          localStorage.theme = dark ? "light" : "dark";
          mode(!dark);
        }}
      >
        {dark ? <Sun /> : <Moon />}
        {t(dark ? "light" : "theme")}
        <i className="switch" />
      </button>
    </>
  );
  function go(k: string) {
    launchSet({});
    formFor(0);
    P(k);
    H("");
    Q("");
    F("");
    E("");
    document.querySelector("main")?.scrollTo(0, 0);
  }
  async function api(url: string, data?: object, refresh = false) {
    const r = await fetch(url, {
      method: data ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF": b?.csrf || "",
        "X-Refresh": refresh ? "1" : "0",
      },
      body: data ? JSON.stringify(data) : undefined,
    });
    if (!r.ok) {
      if (url === "/login") {
        if (r.status === 429) throw Error("loginWait");
        if (r.status === 403) throw Error("loginOrigin");
        if (r.status === 401)
          throw Error(
            r.headers.get("www-authenticate")?.includes("tunnel")
              ? "loginTunnel"
              : "loginPassword",
          );
      }
      if (url.startsWith("/api/staff/") && r.status === 409)
        throw Error((await r.json()).reason);
      if (url.startsWith("/api/staff/") && r.status === 403)
        throw Error("denied");
      if (
        r.status === 409 &&
        (url.startsWith("/api/schedule/") || url.startsWith("/api/catalog/"))
      )
        throw Error((await r.json()).reason);
      if (r.status === 401 || r.status === 403) {
        generation.current++;
        set(undefined);
        L([]);
        go("dashboard");
      }
      throw Error(r.status === 403 ? "denied" : "error");
    }
    if (url === "/api/logout")
      localStorage.setItem("sessionClosed", crypto.randomUUID());
    return r.json();
  }
  const generation = React.useRef(0);
  async function load(refresh = false) {
    const epoch = generation.current;
    try {
      const res = await api("/api/board", undefined, refresh);
      if (epoch !== generation.current) return;
      if (b && b.csrf !== res.csrf) {
        location.reload();
        return;
      }
      set(res);
      E("");
    } catch (e: any) {
      if (refresh || e.message === "denied")
        E(e.message === "denied" ? "denied" : "error");
    } finally {
      R(true);
    }
  }
  useEffect(() => {
    api("/config")
      .then((x) => {
        publish({ ...x, config: { ...empty.config, ...x.config } });
        if (!localStorage.lang) lang(x.config.language === "ar");
        if (!localStorage.theme) mode(x.config.theme === "dark");
        setGuest(x.guest === true);
        setDemo(x.demo);
      })
      .catch(() => E("error"));
    load();
  }, []);
  useEffect(() => {
    if (!b) return;
    let last = Date.now();
    const touch = () => {
      if (lock()) return;
      lastActivity = Date.now();
      if (Date.now() - last > 30000) {
        last = Date.now();
        api("/api/touch", {}).catch(() => E("error"));
      }
    };
    const timer = setInterval(() => load(true), c.refresh * 1000);
    const started = Date.now();
    let lastActivity = started;
    let locked = false;
    const lock = () => {
      if (locked) return true;
      if (
        Date.now() - lastActivity >= 900000 ||
        Date.now() - started >= 28800000
      ) {
        locked = true;
        generation.current++;
        set(undefined);
        L([]);
        go("dashboard");
        E("sessionEnded");
        void api("/api/logout", {}).catch(() => {});
        return true;
      }
    };
    const sync = (e: StorageEvent) => {
      if (e.key === "sessionClosed") {
        generation.current++;
        set(undefined);
        location.reload();
      }
    };
    window.addEventListener("storage", sync);
    const guard = setInterval(lock, 1000);
    document.addEventListener("visibilitychange", lock);
    window.addEventListener("pointerdown", touch);
    window.addEventListener("keydown", touch);
    return () => {
      clearInterval(timer);
      clearInterval(guard);
      window.removeEventListener("storage", sync);
      document.removeEventListener("visibilitychange", lock);
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("keydown", touch);
    };
  }, [b?.csrf, c.refresh]);
  async function act(fn: () => Promise<void>) {
    B(true);
    E("");
    try {
      await fn();
    } catch {
      E("error");
    } finally {
      B(false);
    }
  }
  const alert = err && <p role="alert">{t(err)}</p>;
  if (!ready || demo === undefined) return <p>{alert || t("loading")}</p>;
  if (!b)
    return (
      <div className="entry">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const fields = Object.fromEntries(new FormData(e.currentTarget));
            act(async () => {
              if (!demo) {
                location.assign("/login");
                return;
              }
              try {
                await api("/login", fields);
              } catch (e) {
                const key = e instanceof Error ? e.message : "";
                E(
                  [
                    "loginWait",
                    "loginOrigin",
                    "loginTunnel",
                    "loginPassword",
                  ].includes(key)
                    ? key
                    : "loginConnection",
                );
                return;
              }
              await load(true);
            });
          }}
        >
          {logo}
          <h1>{t("welcome")}</h1>
          {!demo && (
            <div className="secure-login">
              <ShieldCheck />
              <strong>{t("mfaRequired")}</strong>
              <span>{t("mfaHelp")}</span>
            </div>
          )}
          {demo && (
            <>
              <p>{t("demo")}</p>
              {guest ? (
                <>
                  <strong>{t("guestManager")}</strong>
                  <input type="hidden" name="role" value="manager" />
                </>
              ) : (
                <label>
                  {t("role")}
                  <select
                    name="role"
                    defaultValue="manager"
                    onChange={(e) => custom(e.target.value === "staff")}
                  >
                    <option value="staff">{t("staffDemo")}</option>
                    <option value="director">{t("director")}</option>
                    <option value="accountant">{t("finAccountant")}</option>
                    <option value="reviewer">{t("reviewer")}</option>
                    <option value="manager">{t("manager")}</option>
                    <option value="reception">{t("reception")}</option>
                  </select>
                </label>
              )}
              {!guest && customLogin && (
                <label>
                  {t("staffDemoId")}
                  <input
                    name="subject"
                    type="text"
                    required
                    autoComplete="off"
                    dir="ltr"
                  />
                </label>
              )}
              <label>
                {t("password")}
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </label>
            </>
          )}
          {alert}
          <button disabled={busy} className="primary">
            {t("login")}
            <ArrowRight />
          </button>
          <footer>{toggle}</footer>
          {credit}
        </form>
      </div>
    );
  const forms = (
    <Forms
      api={api}
      ar={ar}
      t={t}
      initial={formPatient}
      patients={b.patients}
      rights={b.rights}
    />
  );
  const billing = (
    <Billing
      api={api}
      ar={ar}
      t={t}
      initial={formPatient}
      rights={b.rights}
      logo={logo}
    />
  );
  const reports = b.rights.includes("report.view") && (
    <Reports patients={b.patients} api={api} t={t} ar={ar} rights={b.rights} />
  );
  const canAdmin = b.rights.some((k) =>
    ["users.manage", "catalog.manage", "audit.view", "backup.view"].includes(k),
  );
  const canForms =
    (b.rights.includes("patient.view") && b.rights.includes("consent.read")) ||
    b.rights.some((k) =>
      ["consent.approve", "consent.review", "consent.manage"].includes(k),
    );
  if (b.limited) {
    const panels: Record<string, React.ReactNode> = {};
    if (b.rights.includes("finance.view")) panels.billing = billing;
    if (canForms) panels.forms = forms;
    if (canAdmin)
      panels.admin = (
        <Catalog
          t={t}
          ar={ar}
          today={b.today}
          rights={b.rights}
          api={api}
          refresh={() => load(true)}
        />
      );
    if (
      reports &&
      (b.rights.includes("finance.view") || b.rights.includes("patient.view"))
    )
      panels.reports = reports;
    if (b.rights.includes("settings.manage"))
      panels.settings = (
        <Editor
          key={b.prefs.revision}
          saved={b.prefs}
          t={t}
          ar={ar}
          save={async (data) => {
            const prefs = await api("/api/settings", data);
            set((old) => (old ? { ...old, prefs } : old));
            return prefs;
          }}
        />
      );
    const keys = Object.keys(panels);
    const active = keys.includes(page) ? page : keys[0];
    return (
      <main className="review-only">
        <div className="title">
          <h1>{b.name}</h1>
          {toggle}
          <button
            onClick={async () => {
              await api("/api/logout", {});
              location.reload();
            }}
          >
            {t("logout")}
          </button>
        </div>
        {keys.length > 1 && (
          <div className="tabs">
            {keys.map((k) => (
              <button
                key={k}
                className={k === active ? "selected" : ""}
                onClick={() => go(k)}
              >
                {t(k)}
              </button>
            ))}
          </div>
        )}
        {panels[active] || <p>{t("staffNoAccess")}</p>}
        {credit}
      </main>
    );
  }
  const a = b.appointments,
    by = (...keys: string[]) => a.filter((r) => keys.includes(r.status!));
  const groups: Record<string, Row[]> = {
    dashboard: a,
    appointments: a,
    total: b.patients,
    patients: b.patients,
    arrived: [...new Map(by("arrived").map((r) => [r.patient, r])).values()],
    confirmed: by("confirmed"),
    waiting: by("booked", "confirmed"),
    progress: b.procedures.filter((r) => r.status === "progress"),
    completed: b.procedures.filter((r) => r.status === "completed"),
    absent: by("absent"),
    cancelled: by("cancelled"),
    followup: a.filter((r) => r.followup),
  };
  const home = page === "dashboard",
    people = ["patients", "total"].includes(page),
    proc = ["completed", "progress"].includes(page);
  const doctors = [...new Set(a.map((r) => r.doctor))];
  const rows = (groups[page] || []).filter(
    (r) =>
      (!filter || r.status === filter) &&
      [
        r.name,
        r.arabic,
        r.mobile || b.patients.find((p) => p.id === r.patient)?.mobile,
        id(r.patient || r.id),
        r.doctor,
        r.service,
      ]
        .join(" ")
        .toLowerCase()
        .includes(
          /^([+٠-٩0-9])/u.test(query.trim())
            ? phone(query.trim())
            : query.trim().toLowerCase(),
        ),
  );
  const date = new Date(b.today + "T12:00Z").toLocaleDateString(
    ar ? "ar-AE" : "en-GB",
    {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Dubai",
    },
  );
  const audit = b.rights.includes("audit.view");
  return (
    <div className="shell" data-panel={panel}>
      <header>
        <button aria-label={t("menu")} onClick={() => H("nav")}>
          <Menu />
        </button>
        {logo}
        <button onClick={() => H("daily")}>
          <CalendarDays />
          {t("today")}
        </button>
      </header>
      {panel && (
        <button
          className="shade"
          aria-label={t("close")}
          onClick={() => H("")}
        />
      )}
      <nav>
        {logo}
        <div className="links">
          {Object.entries(nav).map(([k, Icon]) => {
            const enabled =
              [
                "dashboard",
                "patients",
                "timeline",
                "appointments",
                "doctors",
                "settings",
              ].includes(k) ||
              (k === "reports" && !!reports) ||
              (k === "billing" && b.rights.includes("finance.view")) ||
              (k === "forms" && canForms) ||
              (k === "admin" && canAdmin);
            return (
              <React.Fragment key={k}>
                <button
                  disabled={!enabled}
                  title={!enabled ? t("future") : t(k)}
                  className={
                    page === k ||
                    (k === "patients" &&
                      (people || page === "profile" || page === "newPatient"))
                      ? "selected"
                      : ""
                  }
                  onClick={() => go(k)}
                >
                  <Icon />
                  {t(k)}
                  {enabled &&
                    k !== "dashboard" &&
                    (page === k ? <ChevronDown /> : <ChevronRight />)}
                </button>
                {page === k && ["admin", "patients"].includes(k) && (
                  <div className="sub">
                    <Dot />
                    {t(k === "admin" ? "catalog" : "list")}
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
        <div className="bottom">
          {toggle}
          <div className="profile">
            <b className="avatar">{b.name[0]}</b>
            <div>
              {b.name}
              <em>
                {b.job ||
                  t(
                    audit
                      ? "manager"
                      : b.rights.includes("checkin")
                        ? "reception"
                        : "user",
                  )}
              </em>
            </div>
            <button
              title={t("logout")}
              aria-label={t("logout")}
              onClick={() =>
                act(async () => {
                  await api("/api/logout", {});
                  location.reload();
                })
              }
            >
              <LogOut />
            </button>
          </div>
          {credit}
        </div>
      </nav>
      <aside>
        <div className="date">
          <strong>
            <CalendarDays />
            {t("today")}
          </strong>
          <span>{ar ? c.branchAr : c.branchEn}</span>
        </div>
        <div className="day">{date}</div>
        <section>
          {c.order
            .map((k) => [k, cards[k as keyof typeof cards]] as const)
            .map(([k, Icon]) => (
              <button
                key={k}
                data-key={k}
                aria-pressed={page === k}
                onClick={() => go(k)}
                title={
                  t(k) +
                  " · " +
                  t(
                    ["total", "arrived"].includes(k)
                      ? "people"
                      : ["progress", "completed"].includes(k)
                        ? "proc"
                        : "appointments",
                  )
                }
              >
                <Icon />
                <div>
                  {t(k)}
                  <strong>{groups[k].length}</strong>
                </div>
              </button>
            ))}
        </section>
      </aside>
      <main>
        <div className="bar">
          <div>
            <h1>{home ? t("hello") + b.name : t(page)}</h1>
            <p>
              {page === "timeline"
                ? t("dubai")
                : home
                  ? ar
                    ? c.welcomeAr
                    : c.welcomeEn
                  : date}
            </p>
          </div>
          {demo && (
            <span className="pill">
              <Activity />
              {t("demo")}
            </span>
          )}
        </div>
        {alert}
        {page === "timeline" && (
          <Timeline
            key={JSON.stringify(launch)}
            today={b.today}
            launch={launch}
            ar={ar}
            t={t}
            patients={b.patients}
            rights={b.rights}
            api={api}
            refresh={() => load(true)}
            open={open}
            interval={c.refresh}
          />
        )}
        {page === "reports" && reports}
        {page === "billing" && billing}
        {page === "profile" && b.rights.includes("finance.view") && (
          <button
            className="selected"
            onClick={() => {
              go("billing");
              formFor(patient);
            }}
          >
            <Wallet />
            {t("billing")}
          </button>
        )}
        {page === "forms" && forms}
        {page === "profile" && b.rights.includes("consent.read") && (
          <button
            className="selected"
            onClick={() => {
              go("forms");
              formFor(patient);
            }}
          >
            <FileSignature />
            {t("forms")}
          </button>
        )}
        {page === "profile" && b.rights.includes("appointment.create") && (
          <button
            className="primary from-record"
            onClick={() => calendar({ patient })}
          >
            {t("newBooking")}
          </button>
        )}
        {page === "newPatient" && (
          <Registration
            api={api}
            t={t}
            rules={b.rules}
            today={b.today}
            intake={b.rights.includes("intake.create")}
            open={(n) => {
              open(n);
              load(true);
            }}
            cancel={() => go("patients")}
          />
        )}
        {page === "profile" && (
          <Profile
            key={patient}
            n={patient}
            api={api}
            t={t}
            back={() => go("patients")}
          />
        )}
        {page === "settings" && b.rights.includes("settings.manage") && (
          <RulesPanel
            key={b.rules.revision}
            api={api}
            t={t}
            rules={b.rules}
            refresh={() => load(true)}
          />
        )}
        {home && (
          <section className="roster">
            <div className="title">
              <h2>{t("roster")}</h2>
              <button onClick={() => go("doctors")}>
                {t("all")}
                <ArrowRight />
              </button>
            </div>
            <div className="doctors">
              {doctors.map((d, i) => (
                <button
                  key={d}
                  onClick={() => {
                    go("appointments");
                    Q(d!);
                  }}
                >
                  <b className="avatar">
                    {d
                      ?.split(" ")
                      .map((n) => n[0])
                      .join("")}
                  </b>
                  <div>
                    {d}
                    <em>
                      {a.filter((r) => r.doctor === d).length} {t("count")}
                    </em>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
        {groups[page] && (
          <section className="box">
            <div className="title">
              <h2>
                {t(home ? "schedule" : people ? "list" : page)}{" "}
                <b>{rows.length}</b>
              </h2>
              {(home || page === "appointments") &&
                b.rights.includes("appointment.create") && (
                  <button
                    className="new-patient"
                    onClick={() => calendar({ patient: 0 })}
                  >
                    ＋ {t("newBooking")}
                  </button>
                )}
              {(home || people) && b.rights.includes("patient.create") && (
                <button
                  className="new-patient"
                  onClick={() => go("newPatient")}
                >
                  ＋ {t("newPatient")}
                </button>
              )}
              {!people && !proc && (
                <select
                  aria-label={t("filter")}
                  value={filter}
                  onChange={(e) => F(e.target.value)}
                >
                  <option value="">{t("allstatus")}</option>
                  {[...new Set(groups[page].map((r) => r.status!))].map((k) => (
                    <option key={k} value={k}>
                      {t(k)}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="search">
              <Search />
              <input
                type="search"
                aria-label={t("search")}
                placeholder={t("search")}
                value={query}
                onChange={(e) => Q(e.target.value)}
              />
            </div>
            {people && b.rights.includes("identity.search") && (
              <Identity t={t} api={api} open={open} />
            )}
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {(people
                      ? ["id", "patient", "phone"]
                      : ["time", "patient", "doctor", "service", "status"]
                    ).map((k) => (
                      <th key={k}>{t(k)}</th>
                    ))}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      {people ? (
                        <>
                          <td>{id(r.id)}</td>
                          <td>
                            <button
                              className="person"
                              onClick={() => open(r.id)}
                            >
                              {r.name}
                            </button>
                          </td>
                          <td dir="ltr">{r.mobile}</td>
                        </>
                      ) : (
                        <>
                          <td>
                            {proc ? (
                              <strong>{r.time}</strong>
                            ) : (
                              <button
                                className="person"
                                title={t("details")}
                                onClick={() => calendar({ id: r.id })}
                              >
                                {r.time}
                              </button>
                            )}
                            {r.minutes && (
                              <em>
                                {r.minutes} {t("minutes")}
                              </em>
                            )}
                          </td>
                          <td>
                            <button
                              className="person"
                              onClick={() => open(r.patient!)}
                            >
                              {r.name}
                            </button>
                            <em>{id(r.patient!)}</em>
                          </td>
                          <td>{r.doctor}</td>
                          <td>
                            {r.service}
                            {r.followup && <em>{t("followup")}</em>}
                          </td>
                          <td>
                            <span className={"badge " + r.status}>
                              {t(r.status!)}
                            </span>
                          </td>
                        </>
                      )}
                      <td>
                        {b.rights.includes("checkin") &&
                          ["booked", "confirmed"].includes(r.status!) && (
                            <button
                              className="check"
                              disabled={busy}
                              onClick={() =>
                                act(async () => {
                                  await api("/api/checkin", {
                                    id: r.id,
                                    revision: r.revision,
                                  });
                                  await load(true);
                                })
                              }
                            >
                              {t("check")}
                            </button>
                          )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!rows.length && <p className="empty">{t("empty")}</p>}
          </section>
        )}
        {page === "doctors" &&
          doctors.map((d) => (
            <section className="box" key={d}>
              <h2>{d}</h2>
              {a
                .filter((r) => r.doctor === d)
                .map((r) => (
                  <p className="line" key={r.id}>
                    {proc ? (
                      <strong>{r.time}</strong>
                    ) : (
                      <button
                        className="person"
                        title={t("details")}
                        onClick={() => calendar({ id: r.id })}
                      >
                        {r.time}
                      </button>
                    )}
                    {r.name} · {r.service}
                    <span className={"badge " + r.status}>{t(r.status!)}</span>
                  </p>
                ))}
            </section>
          ))}
        {page === "settings" && (
          <>
            {b.rights.includes("settings.manage") && (
              <Editor
                ar={ar}
                t={t}
                saved={b.prefs}
                save={async (data) => {
                  const prefs = await api("/api/settings", data);
                  set((old) => (old ? { ...old, prefs } : old));
                  return prefs;
                }}
              />
            )}
            <section className="box">{toggle}</section>
          </>
        )}
        {page === "admin" && (
          <Catalog
            t={t}
            ar={ar}
            today={b.today}
            rights={b.rights}
            api={api}
            refresh={() => load(true)}
            timeline={(n) => calendar({ hours: n })}
          />
        )}
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
