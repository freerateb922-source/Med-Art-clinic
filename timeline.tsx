import { useState as use, useEffect } from "react";
import { ChevronLeft, ChevronRight, Plus, Clock3, X } from "lucide-react";
import {
  plus,
  clock,
  minute,
  weekDay,
  validDay,
  statuses,
  available,
} from "./calendar.js";
import { fileNumber } from "./registration.js";
type Named = { id: number; name: string; active: boolean; duration: number };
type Booking = {
  id: number;
  revision: number;
  patient: number;
  name: string;
  doctor: number;
  service: number;
  minutes: number;
  day: string;
  time: string;
  status: string;
  followup: boolean;
};
type Schedule = {
  rows: Booking[];
  doctors: Named[];
  services: Named[];
  shifts: { doctor: number; weekday: number; opens: number; closes: number }[];
  off: { doctor: number; day: string }[];
  eligible: { doctor: number; service: number }[];
};
type Props = {
  today: string;
  launch: { id?: number; patient?: number; hours?: number };
  ar: boolean;
  t: (s: string) => string;
  patients: { id: number; name: string; mobile?: string }[];
  rights: string[];
  api: (url: string, data: object) => Promise<any>;
  refresh: () => Promise<void>;
  open: (id: number) => void;
  interval: number;
};
const nowDubai = () => new Date(Date.now() + 14400000).toISOString();
export function Timeline({
  today,
  launch,
  ar,
  t,
  patients,
  rights,
  api,
  refresh,
  open,
  interval,
}: Props) {
  const [moving, move] = use<Booking>();
  const [day, D] = use(today),
    [view, V] = use("day"),
    [data, S] = use<Schedule>(),
    [doc, A] = use(launch.hours || 0),
    [service, B] = use(0),
    [status, C] = use(""),
    [selected, I] = use(launch.id),
    [panel, P] = use(
      launch.hours ? "hours" : launch.patient !== undefined ? "book" : "",
    ),
    [error, E] = use(""),
    [busy, L] = use(false),
    [tick, R] = use(0),
    [log, H] = use<any[]>([]),
    [now, N] = use(nowDubai()),
    [confirm, K] = use(""),
    [seed, U] = use({
      patient: launch.patient || 0,
      doctor: 0,
      time: "",
      followup: false,
    });
  const firstMonth = day.slice(0, 8) + "01",
    monday = (s: string) => plus(s, -((weekDay(s) + 6) % 7));
  const first =
    view === "month" ? monday(firstMonth) : view === "week" ? monday(day) : day;
  const days = view === "month" ? 42 : view === "week" ? 7 : 1;
  const dates = Array.from({ length: days }, (_, i) => plus(first, i));
  const can = (k: string) => rights.includes(k);
  const fmt = (s: string, options: Intl.DateTimeFormatOptions) =>
    new Date(s).toLocaleDateString(ar ? "ar-AE" : "en-GB", {
      ...options,
      timeZone: "UTC",
    });
  useEffect(() => {
    let dead = false,
      seq = 0;
    async function fetchList() {
      const request = ++seq;
      try {
        const r = await api("/api/schedule/list", { day: first, days });
        if (!dead && request === seq) {
          S(r);
          N(nowDubai());
        }
      } catch {
        if (!dead) E("error");
      }
    }
    fetchList();
    const timer = setInterval(fetchList, interval * 1000);
    return () => {
      dead = true;
      clearInterval(timer);
    };
  }, [first, days, tick, interval]);
  useEffect(() => {
    let dead = false;
    H([]);
    if (selected)
      api("/api/schedule/history", { id: selected })
        .then((r) => {
          if (!dead) H(r);
        })
        .catch(() => {
          if (!dead) E("error");
        });
    return () => {
      dead = true;
    };
  }, [selected, tick]);
  function close() {
    I(undefined);
    P("");
    E("");
    K("");
  }
  function navigate(s: string, v = view) {
    if (!validDay(s)) return;
    close();
    D(s);
    V(v);
  }
  function step(n: number) {
    navigate(
      view === "month"
        ? new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1 + n, 1))
            .toISOString()
            .slice(0, 10)
        : plus(day, n * days),
    );
  }
  async function mutate(path: string, body: object, after?: (r: any) => void) {
    if (busy) return;
    L(true);
    E("");
    try {
      const result = await api("/api/" + path, body);
      close();
      after?.(result);
      R((n) => n + 1);
      await refresh();
    } catch (e: any) {
      E(e.message || "error");
    } finally {
      L(false);
    }
  }
  if (!data) return <p>{t(error || "loading")}</p>;
  const { doctors, services, rows, shifts, off, eligible } = data;
  const names = (list: Named[], n: number) =>
    list.find((d) => d.id === n)?.name;
  const filtered = rows.filter(
    (r) =>
      (!doc || r.doctor === doc) &&
      (!service || r.service === service) &&
      (!status || r.status === status),
  );
  const shown = doctors.filter(
    (d) =>
      (!doc || d.id === doc) &&
      (d.active || rows.some((r) => r.doctor === d.id)),
  );
  const a = rows.find((r) => r.id === selected);
  function show(r: Booking) {
    close();
    document.querySelector("main")?.scrollTo(0, 0);
    I(r.id);
    D(r.day);
    V("day");
  }
  function create(doctor = doc, time = "", patient = 0, followup = false) {
    close();
    document.querySelector("main")?.scrollTo(0, 0);
    U({ doctor, time, patient, followup });
    P("book");
  }
  const shift = (id: number, s: string) =>
    off.some((o) => o.doctor === id && o.day === s)
      ? undefined
      : shifts.find((w) => w.doctor === id && w.weekday === weekDay(s));
  const hourNow = minute(now.slice(11, 16));
  const target = a ? { id: a.id, revision: a.revision } : {};
  function change(s: string) {
    if (["cancelled", "absent", "completed"].includes(s) && confirm !== s) {
      K(s);
      return;
    }
    mutate(s === "arrived" ? "checkin" : "schedule/status", {
      ...target,
      status: s,
    });
  }
  const rangeStart =
    Math.floor(
      Math.min(
        540,
        ...shown.map((d) => shift(d.id, day)?.opens ?? 540),
        ...filtered.map((r) => minute(r.time)),
      ) / 60,
    ) * 60;
  const rangeEnd =
    Math.ceil(
      Math.max(
        1080,
        ...shown.map((d) => shift(d.id, day)?.closes ?? 1080),
        ...filtered.map((r) => minute(r.time) + r.minutes),
      ) / 60,
    ) * 60;
  const hours = Array.from(
    { length: (rangeEnd - rangeStart) / 60 },
    (_, i) => rangeStart + 60 * i,
  );
  const span = rangeEnd - rangeStart,
    pct = (n: number) => (100 * n) / span + "%";
  const tab = (k: string) => {
    move(k === "move" ? a : undefined);
    close();
    P(k);
  };
  return (
    <div className="cal">
      <div className="calbar">
        <div className="seg">
          {["day", "week", "month"].map((k) => (
            <button
              key={k}
              aria-pressed={view === k}
              onClick={() => navigate(day, k)}
            >
              {t(k)}
            </button>
          ))}
        </div>
        <button onClick={() => navigate(today)}>{t("today")}</button>
        <div className="calrow" dir="ltr">
          <button aria-label={t("prev")} onClick={() => step(-1)}>
            <ChevronLeft />
          </button>
          <input
            aria-label={t("dateLabel")}
            type="date"
            value={day}
            onChange={(e) => navigate(e.target.value)}
          />
          <button aria-label={t("next")} onClick={() => step(1)}>
            <ChevronRight />
          </button>
        </div>
        {can("appointment.create") && (
          <button className="primary addslot" onClick={() => create()}>
            <Plus />
            {t("newBooking")}
          </button>
        )}
      </div>
      <div className="calbar">
        {[
          [doctors, doc, A, "allDoctors"],
          [services, service, B, "allServices"],
        ].map(([list, value, fn, k]: any) => (
          <select
            key={k}
            aria-label={t(k)}
            value={value}
            onChange={(e) => fn(+e.target.value)}
          >
            <option value={0}>{t(k)}</option>
            {list.map((d: Named) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        ))}
        <select
          aria-label={t("allstatus")}
          value={status}
          onChange={(e) => C(e.target.value)}
        >
          <option value="">{t("allstatus")}</option>
          {statuses.map((s) => (
            <option key={s} value={s}>
              {t(s)}
            </option>
          ))}
        </select>
        {can("schedule.manage") && (
          <button onClick={() => tab("hours")}>
            <Clock3 />
            {t("hours")}
          </button>
        )}
      </div>
      {error && <p role="alert">{t(error)}</p>}
      {(panel || a) && (
        <section className="box detail">
          <div className="title">
            <h2>
              {t(panel === "book" ? "newBooking" : panel || "details")}
              {a ? " · #" + a.id : ""}
            </h2>
            <button aria-label={t("close")} onClick={close}>
              <X />
            </button>
          </div>
          {panel ? (
            <BookingForm
              key={panel + JSON.stringify(seed) + day}
              {...{
                data,
                day,
                t,
                patients,
                seed,
                service,
                doc,
                busy,
                mutate,
                navigate,
                can,
                error,
                api,
                fmt,
              }}
              edit={panel === "move" ? moving : undefined}
              hours={panel === "hours"}
            />
          ) : (
            a && (
              <>
                <div className="calrow">
                  <button className="person" onClick={() => open(a.patient)}>
                    {a.name} · {fileNumber(a.patient)}
                  </button>
                  <span className={"badge " + a.status}>{t(a.status)}</span>
                </div>
                <p>
                  {a.day} · {a.time}–{clock(minute(a.time) + a.minutes)} ·{" "}
                  {names(doctors, a.doctor)} · {names(services, a.service)} ·{" "}
                  {t(a.followup ? "followup" : "regular")}
                </p>
                <div className="calrow">
                  {[
                    [
                      "confirmed",
                      "confirmBooking",
                      a.status === "booked" && can("appointment.edit"),
                    ],
                    [
                      "arrived",
                      "check",
                      day === today &&
                        ["booked", "confirmed"].includes(a.status) &&
                        can("checkin"),
                    ],
                    [
                      "absent",
                      "absent",
                      day + "T" + a.time <= now &&
                        ["booked", "confirmed"].includes(a.status) &&
                        can("appointment.edit"),
                    ],
                    [
                      "cancelled",
                      "cancelBooking",
                      ["booked", "confirmed"].includes(a.status) &&
                        can("appointment.cancel"),
                    ],
                    [
                      "progress",
                      "begin",
                      a.status === "arrived" && can("procedure.track"),
                    ],
                    [
                      "completed",
                      "finish",
                      a.status === "progress" && can("procedure.track"),
                    ],
                  ].map(
                    ([s, label, ok]: any) =>
                      ok && (
                        <button
                          className="selected"
                          key={s}
                          disabled={busy}
                          onClick={() => change(s)}
                        >
                          {confirm === s ? t("confirmAction") + " · " : ""}
                          {t(label)}
                        </button>
                      ),
                  )}
                  {can("appointment.edit") &&
                    ["booked", "confirmed"].includes(a.status) && (
                      <button onClick={() => tab("move")}>{t("move")}</button>
                    )}
                  {can("appointment.create") && (
                    <button
                      onClick={() => create(a.doctor, "", a.patient, true)}
                    >
                      ＋ {t("followup")}
                    </button>
                  )}
                </div>
                <details>
                  <summary>{t("recent")}</summary>
                  {log.map((h, i) => (
                    <p key={i}>
                      {h.stamp} · {h.name || "—"} ·{" "}
                      {t(h.event === "status" ? h.status : h.event)}{" "}
                      {h.event === "moved"
                        ? h.previous + " → " + h.scheduled
                        : ""}{" "}
                      {h.details?.override}
                    </p>
                  ))}
                </details>
              </>
            )
          )}
        </section>
      )}
      <section className="box plan">
        <div className="title">
          <h2>
            {fmt(
              day,
              view === "month"
                ? { month: "long", year: "numeric" }
                : view === "day"
                  ? { weekday: "long", day: "numeric", month: "long" }
                  : { day: "numeric", month: "short" },
            )}
            {view === "week" ? " · " + dates[0] + " – " + dates[6] : ""}
          </h2>
          <span className="pill">
            {filtered.length} {t("appointments")}
          </span>
        </div>
        {view === "day" ? (
          <div className="scroll" dir="ltr">
            <div
              className="timegrid"
              style={{ minWidth: 145 + hours.length * 72 }}
            >
              <div className="track">
                <strong>{t("doctor")}</strong>
                <div className="scale">
                  {hours.map((n) => (
                    <span key={n}>{clock(n)}</span>
                  ))}
                </div>
              </div>
              {shown.map((d) => {
                const w = shift(d.id, day),
                  list = filtered.filter((r) => r.doctor === d.id),
                  events = list.filter((r) => available(r.status)),
                  occupied = rows.filter(
                    (r) => r.doctor === d.id && available(r.status),
                  ),
                  lanes: number[] = [];
                const blocks = events.map((r) => {
                  const n = minute(r.time);
                  let lane = lanes.findIndex((end) => end <= n);
                  if (lane < 0) lane = lanes.length;
                  lanes[lane] = n + r.minutes;
                  return { r, n, lane };
                });
                return (
                  <div className="track" key={d.id}>
                    <div>
                      <strong>{d.name}</strong>
                      <em>
                        {w
                          ? clock(w.opens) + " – " + clock(w.closes)
                          : t("unavailable")}
                      </em>
                    </div>
                    <div
                      className="lane"
                      style={{ height: Math.max(78, lanes.length * 58 + 14) }}
                    >
                      {hours.map((n) => (
                        <i key={n} style={{ left: pct(n - rangeStart) }} />
                      ))}
                      {w &&
                        Array.from(
                          { length: Math.floor((w.closes - w.opens) / 30) },
                          (_, i) => w.opens + i * 30,
                        )
                          .filter(
                            (n) =>
                              d.active &&
                              can("appointment.create") &&
                              day + "T" + clock(n) >= now.slice(0, 16) &&
                              !occupied.some(
                                (r) =>
                                  minute(r.time) < n + 30 &&
                                  minute(r.time) + r.minutes > n,
                              ),
                          )
                          .map((n) => (
                            <button
                              key={n}
                              className="slot"
                              title={t("book") + " · " + clock(n)}
                              style={{
                                left: pct(n - rangeStart),
                                width: pct(30),
                              }}
                              onClick={() => create(d.id, clock(n))}
                            >
                              +
                            </button>
                          ))}
                      {blocks.map(({ r, n, lane }) => (
                        <button
                          key={r.id}
                          className={"block " + r.status}
                          title={r.time + " · " + r.name + " · " + t(r.status)}
                          style={{
                            left: pct(n - rangeStart),
                            width: pct(r.minutes),
                            top: 9 + 58 * lane,
                          }}
                          onClick={() => show(r)}
                        >
                          <strong>{r.name.split(" ")[0]}</strong>
                          <span>{r.time}</span>
                        </button>
                      ))}
                      {day === today &&
                        hourNow >= rangeStart &&
                        hourNow < rangeEnd && (
                          <i
                            className="now"
                            style={{ left: pct(hourNow - rangeStart) }}
                          />
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="month">
            {dates.slice(0, 7).map((s) => (
              <strong key={s}>{fmt(s, { weekday: "short" })}</strong>
            ))}
            {dates.map((s) => {
              const items = filtered.filter((r) => r.day === s);
              return (
                <div className={s === today ? "current" : ""} key={s}>
                  <button onClick={() => navigate(s, "day")}>
                    {s.slice(-2)} · {items.length}
                  </button>
                  {items
                    .slice(0, view === "month" ? 2 : items.length)
                    .map((r) => (
                      <button key={r.id} onClick={() => show(r)}>
                        {r.time} {r.name}
                      </button>
                    ))}
                </div>
              );
            })}
          </div>
        )}
      </section>
      {view === "day" && (
        <section className="box">
          <h2>{t("appointments")}</h2>
          {!filtered.length && <p>{t("empty")}</p>}
          {filtered.map((r) => (
            <button
              className="line entryline"
              key={r.id}
              onClick={() => show(r)}
            >
              <strong>{r.time}</strong>
              {r.name}
              <em>
                {names(doctors, r.doctor)} · {names(services, r.service)} ·{" "}
                {r.minutes} {t("minutes")} {r.followup && t("followup")}
              </em>
              <span className={"badge " + r.status}>{t(r.status)}</span>
            </button>
          ))}
        </section>
      )}
    </div>
  );
}
type FormProps = Pick<Props, "patients" | "t" | "api"> & {
  data: Schedule;
  day: string;
  seed: { doctor: number; time: string; patient: number; followup: boolean };
  service: number;
  doc: number;
  busy: boolean;
  error: string;
  edit?: Booking;
  hours: boolean;
  can: (k: string) => boolean;
  navigate: (s: string, v: string) => void;
  mutate: (
    path: string,
    body: object,
    after?: (r: any) => void,
  ) => Promise<void>;
  fmt: (s: string, opts: Intl.DateTimeFormatOptions) => string;
};
function BookingForm({
  data,
  day,
  t,
  patients,
  seed,
  service,
  doc,
  busy,
  error,
  edit,
  hours,
  can,
  navigate,
  mutate,
  api,
  fmt,
}: FormProps) {
  const doctors = data.doctors.filter((d) => d.active);
  const [d, D] = use(
    edit?.doctor || (hours ? doc : seed.doctor) || doctors[0]?.id || 0,
  );
  const services = data.services.filter(
    (s) =>
      s.active &&
      data.eligible.some((x) => x.doctor === d && x.service === s.id),
  );
  const [s, S] = use(
    edit?.service ||
      services.find((x) => x.id === service)?.id ||
      services[0]?.id ||
      0,
  );
  const [date, Y] = use(day),
    [pat, J] = use(edit?.patient || seed.patient),
    [duration, M] = use(
      edit?.minutes || services.find((x) => x.id === s)?.duration || 30,
    ),
    [follow, F] = use(edit?.followup ?? seed.followup),
    [time, T] = use(edit?.time || seed.time),
    [reason, O] = use(""),
    [schedule, Z] = use<Schedule>(),
    [failed, G] = use(false);
  useEffect(() => {
    let dead = false;
    Z(undefined);
    G(false);
    api("/api/schedule/list", { day: date, days: 1 })
      .then((r) => {
        if (!dead) Z(r);
      })
      .catch(() => {
        if (!dead) G(true);
      });
    return () => {
      dead = true;
    };
  }, [date, data]);
  const shift = schedule?.shifts.find(
    (x) => x.doctor === d && x.weekday === weekDay(date),
  );
  const leave = schedule?.off.some((x) => x.doctor === d);
  const starts =
    shift && !leave
      ? Array.from(
          {
            length: Math.max(
              0,
              Math.floor((shift.closes - shift.opens - duration) / 15) + 1,
            ),
          },
          (_, i) => shift.opens + 15 * i,
        ).filter(
          (n) =>
            date + "T" + clock(n) >= nowDubai().slice(0, 16) &&
            !schedule?.rows.some(
              (r) =>
                r.id !== edit?.id &&
                (r.doctor === d || r.patient === pat) &&
                available(r.status) &&
                minute(r.time) < n + duration &&
                minute(r.time) + r.minutes > n,
            ),
        )
      : [];
  return (
    <form
      className="patient-form bookform"
      onSubmit={(e) => {
        e.preventDefault();
        const base = { doctor: d, day: date };
        if (hours) {
          const f = new FormData(e.currentTarget),
            kind = (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
              "value",
            );
          mutate(
            "schedule/hours",
            {
              ...base,
              kind,
              start: minute(String(f.get("opens"))),
              end: minute(String(f.get("closes"))),
            },
            () => navigate(date, "day"),
          );
          return;
        }
        mutate(
          "schedule/save",
          {
            ...base,
            patient: pat,
            service: s,
            minutes: duration,
            start: minute(time),
            followup: follow,
            id: edit?.id,
            revision: edit?.revision,
            reason,
          },
          () => navigate(date, "day"),
        );
      }}
    >
      <fieldset disabled={busy}>
        <div className="inputs">
          {!hours && (
            <label>
              {t("patient")}
              <select
                name="patient"
                disabled={!!edit}
                required
                value={pat || ""}
                onChange={(e) => J(+e.target.value)}
              >
                <option value="">{t("selectPatient")}</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {fileNumber(p.id)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {t("doctor")}
            <select
              name="doctor"
              required
              value={d}
              onChange={(e) => {
                D(+e.target.value);
                S(0);
                T("");
              }}
            >
              {doctors.map((x) => (
                <option value={x.id} key={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("dateLabel")}
            <input
              type="date"
              name="day"
              required
              value={date}
              onChange={(e) => validDay(e.target.value) && Y(e.target.value)}
            />
          </label>
          {hours ? (
            <div
              className="shift"
              key={d + date + shift?.opens + ":" + shift?.closes}
            >
              <label>
                {t("start")}
                <input
                  type="time"
                  required
                  name="opens"
                  defaultValue={clock(shift?.opens ?? 540)}
                />
              </label>
              <label>
                {t("end")}
                <input
                  type="time"
                  required
                  name="closes"
                  defaultValue={clock(shift?.closes ?? 1080)}
                />
              </label>
            </div>
          ) : (
            <>
              <label>
                {t("service")}
                <select
                  name="service"
                  required
                  value={s || ""}
                  onChange={(e) => {
                    S(+e.target.value);
                    M(
                      services.find((x) => x.id === +e.target.value)
                        ?.duration || 30,
                    );
                  }}
                >
                  <option value="">—</option>
                  {services.map((x) => (
                    <option value={x.id} key={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("start")}
                <input
                  type="time"
                  name="start"
                  required
                  value={time}
                  onChange={(e) => T(e.target.value)}
                />
              </label>
              <label>
                {t("duration")}
                <input
                  type="number"
                  min={5}
                  max={480}
                  required
                  value={duration || ""}
                  onChange={(e) =>
                    M(Math.max(0, Math.min(480, +e.target.value)))
                  }
                />
              </label>
            </>
          )}
        </div>
        {failed ? (
          <p role="alert">{t("error")}</p>
        ) : !schedule ? (
          <p>{t("loading")}</p>
        ) : hours ? (
          <>
            <p>
              {fmt(date, { weekday: "long" })} · {t("weeklyNote")}
            </p>
            <div className="calrow">
              {["weekly", "closed", leave ? "restore" : "off"].map((k) => (
                <button key={k} value={k} className="selected">
                  {t(k)}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <label>
              <input
                name="followup"
                type="checkbox"
                checked={follow}
                onChange={(e) => F(e.target.checked)}
              />
              {t("followup")}
            </label>
            <p>
              {t("slots")} ·{" "}
              {shift && !leave
                ? clock(shift.opens) + " – " + clock(shift.closes)
                : t("unavailable")}
            </p>
            <div className="times" dir="ltr">
              {starts.map((n) => (
                <button
                  key={n}
                  type="button"
                  className={time === clock(n) ? "selected" : ""}
                  onClick={() => T(clock(n))}
                >
                  {clock(n)}
                </button>
              ))}
            </div>
            {can("appointment.override") &&
              (error === "doctorBusy" || reason) && (
                <label>
                  {t("override")}
                  <input
                    name="reason"
                    value={reason}
                    minLength={8}
                    maxLength={200}
                    onChange={(e) => O(e.target.value)}
                  />
                </label>
              )}
            <button className="primary" type="submit">
              {t(edit ? "move" : "book")}
            </button>
          </>
        )}
      </fieldset>
    </form>
  );
}
