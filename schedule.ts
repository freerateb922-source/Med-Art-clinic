import type { Query } from "./db.js";
import { validDay, weekDay, clock } from "./calendar.js";
const int = (x: unknown, min = 1, max = 2147483647) =>
  Number.isInteger(x) && Number(x) >= min && Number(x) <= max;
export async function schedule(
  q: Query,
  u: { id: number; rights: string[] },
  path: string,
  b: any,
  audit: (s: string) => Promise<any>,
): Promise<[number, unknown]> {
  const has = (s: string) => u.rights.includes(s);
  const deny = async (): Promise<[number, null]> => {
    await audit("denied");
    return [403, null];
  };
  if (!has("patient.view") || !has("daily.view")) return deny();
  const bad = (reason: string): [number, object] => [409, { reason }];
  if (!b) return [400, null];
  if (path === "/schedule/save" || path === "/schedule/hours")
    await q("select revision from catalog_state where singleton for share");
  const { day, doctor, service, patient, start, minutes, id, revision } = b;
  if (path === "/schedule/list") {
    if (!validDay(day) || !int(b.days, 1, 42)) return [400, null];
    const doctors = await q("select id,name,active from doctors order by name");
    const services = await q(
      "select id,name,duration,active from services order by name",
    );
    const eligible = await q("select doctor,service from eligible");
    const shifts = await q("select * from shifts");
    const off = await q(
      "select doctor,to_char(day,'YYYY-MM-DD') as day from days_off where day>=$1::date and day<$1::date+$2::int",
      [day, b.days],
    );
    const rows = await q(
      `select a.id,a.doctor,a.patient,a.service,p.name,a.status,a.minutes,a.followup,a.revision,to_char(a.starts at time zone 'Asia/Dubai','YYYY-MM-DD') as day,to_char(a.starts at time zone 'Asia/Dubai','HH24:MI') as time from appointments a join patients p on p.id=a.patient where a.starts>=($1::date::timestamp at time zone 'Asia/Dubai') and a.starts<(($1::date+$2::int)::timestamp at time zone 'Asia/Dubai') order by a.starts,a.id`,
      [day, b.days],
    );
    return [200, { doctors, services, eligible, shifts, off, rows }];
  }
  if (path === "/schedule/history" && int(id)) {
    await audit("details #" + id);
    return [
      200,
      await q(
        "select h.event,h.status,h.details,e.name,to_char(h.at at time zone 'Asia/Dubai','YYYY-MM-DD HH24:MI') as stamp,to_char(h.previous_start at time zone 'Asia/Dubai','YYYY-MM-DD HH24:MI') as previous,to_char(h.scheduled_start at time zone 'Asia/Dubai','YYYY-MM-DD HH24:MI') as scheduled from history h left join accounts a on a.id=h.actor left join employees e on e.id=a.employee where h.appointment=$1 order by h.id desc",
        [id],
      ),
    ];
  }
  if (path === "/schedule/hours") {
    if (!has("schedule.manage")) return deny();
    if (
      !int(doctor) ||
      !validDay(day) ||
      !["off", "restore", "weekly", "closed"].includes(b.kind)
    )
      return [400, null];
    if (
      !(
        await q("select id from doctors where id=$1 and active for update", [
          doctor,
        ])
      ).length
    )
      return [400, null];
    const weekly = ["weekly", "closed"].includes(b.kind),
      w = weekDay(day);
    if (
      b.kind === "weekly" &&
      (!int(start, 0, 1439) || !int(b.end, start + 1, 1440))
    )
      return [400, null];
    const blocked = await q(
      `select id from appointments where doctor=$1 and status in ('booked','confirmed','arrived','progress') and starts+minutes*interval '1 minute'>now() and ${weekly ? "extract(dow from starts at time zone 'Asia/Dubai')=$2" : "(starts at time zone 'Asia/Dubai')::date=$2"} and (extract(hour from starts at time zone 'Asia/Dubai')*60+extract(minute from starts at time zone 'Asia/Dubai')<$3 or extract(hour from starts at time zone 'Asia/Dubai')*60+extract(minute from starts at time zone 'Asia/Dubai')+minutes>$4) limit 1`,
      [
        doctor,
        weekly ? w : day,
        b.kind === "weekly" ? start : 0,
        b.kind === "weekly" ? b.end : 0,
      ],
    );
    if (blocked.length && b.kind !== "restore") return bad("existing");
    if (weekly) {
      await q("delete from shifts where doctor=$1 and weekday=$2", [doctor, w]);
      if (b.kind === "weekly")
        await q("insert into shifts values($1,$2,$3,$4)", [
          doctor,
          w,
          start,
          b.end,
        ]);
    } else if (b.kind === "off")
      await q("insert into days_off values($1,$2) on conflict do nothing", [
        doctor,
        day,
      ]);
    else
      await q("delete from days_off where doctor=$1 and day=$2", [doctor, day]);
    await audit("hours #" + doctor + " " + day + " " + b.kind);
    return [200, true];
  }
  if (path !== "/schedule/save" && path !== "/schedule/status")
    return [404, null];
  const edit = id !== undefined;
  if (edit && (!int(id) || !int(revision, 0))) return [400, null];
  const [old] = edit
    ? await q(
        "select *,starts<=now() as due,(starts at time zone 'Asia/Dubai')::date=(now() at time zone 'Asia/Dubai')::date as today from appointments where id=$1 for update",
        [id],
      )
    : [];
  if (edit && (!old || revision !== old.revision)) return bad("stale");
  let result,
    event = "status",
    details = {};
  if (path === "/schedule/save") {
    if (!has(edit ? "appointment.edit" : "appointment.create")) return deny();
    if (
      !validDay(day) ||
      !int(doctor) ||
      !int(patient) ||
      !int(service) ||
      !int(start, 0, 1439) ||
      !int(minutes, 5, 480) ||
      typeof b.followup !== "boolean"
    )
      return [400, null];
    if (
      edit &&
      (!["booked", "confirmed"].includes(old.status) || old.patient !== patient)
    )
      return bad("stale");
    const stamp = day + "T" + clock(start) + ":00+04:00";
    if (
      !(
        await q("select id from doctors where id=$1 and active for update", [
          doctor,
        ])
      ).length ||
      !(await q("select id from patients where id=$1 for update", [patient]))
        .length
    )
      return [400, null];
    const [eligible] = await q(
      "select 1 from eligible e join services s on s.id=e.service where doctor=$1 and service=$2 and s.active",
      [doctor, service],
    );
    if (!eligible) return bad("ineligible");
    const [shift] = await q(
      "select 1 from shifts where doctor=$1 and weekday=$2 and opens<=$3 and closes>=$4 and not exists(select 1 from days_off where doctor=$1 and day=$5) and $6::timestamptz>=date_trunc('minute',now())",
      [doctor, weekDay(day), start, start + minutes, day, stamp],
    );
    if (!shift) return bad("outside");
    const conflicts = await q(
      "select id,patient from appointments where (doctor=$1 or patient=$2) and id<>$3 and status not in ('cancelled','absent') and starts<$4::timestamptz+$5::int*interval '1 minute' and starts+minutes*interval '1 minute'>$4::timestamptz",
      [doctor, patient, id || 0, stamp, minutes],
    );
    if (conflicts.some((x) => x.patient === patient)) return bad("patientBusy");
    const reason = typeof b.reason === "string" ? b.reason.trim() : "";
    if (reason && !has("appointment.override")) return deny();
    if (conflicts.length && (reason.length < 8 || reason.length > 200))
      return bad("doctorBusy");
    const args = [
      doctor,
      service,
      stamp,
      minutes,
      b.followup,
      conflicts.length ? reason : null,
      u.id,
    ];
    [result] = edit
      ? await q(
          "update appointments set doctor=$1,service=$2,starts=$3,minutes=$4,followup=$5,override_reason=$6,changed_by=$7,revision=revision+1,status='booked' where id=$8 returning *",
          [...args, id],
        )
      : await q(
          "insert into appointments(doctor,service,starts,minutes,followup,override_reason,changed_by,patient,status) values($1,$2,$3,$4,$5,$6,$7,$8,'booked') returning *",
          [...args, patient],
        );
    event = edit ? "moved" : "created";
    details = {
      doctor,
      service,
      minutes,
      followup: b.followup,
      previous: old && {
        doctor: old.doctor,
        service: old.service,
        minutes: old.minutes,
        followup: old.followup,
        status: old.status,
      },
      override: result.override_reason,
      conflicts: conflicts.map((x) => x.id),
    };
  } else {
    if (!old) return [400, null];
    const next = b.status;
    if (
      !has(
        next === "cancelled"
          ? "appointment.cancel"
          : ["progress", "completed"].includes(next)
            ? "procedure.track"
            : "appointment.edit",
      )
    )
      return deny();
    const allowed: Record<string, string[]> = {
      booked: ["confirmed", "cancelled", "absent"],
      confirmed: ["cancelled", "absent"],
      arrived: ["progress"],
      progress: ["completed"],
    };
    if (!allowed[old.status]?.includes(next)) return bad("stale");
    if (next === "absent" && !old.due) return bad("early");
    if (next === "progress" || next === "completed") {
      const [v] = await q("select id from visits where appointment=$1", [id]);
      if (!v) return bad("stale");
      if (next === "progress")
        await q("insert into procedures(visit,started) values($1,now())", [
          v.id,
        ]);
      else if (
        !(
          await q(
            "update procedures set finished=now() where visit=$1 and finished is null returning id",
            [v.id],
          )
        ).length
      )
        return bad("stale");
    }
    [result] = await q(
      "update appointments set status=$1,revision=revision+1,changed_by=$2 where id=$3 returning *",
      [next, u.id, id],
    );
  }
  await q(
    "insert into history(appointment,status,actor,event,previous_start,scheduled_start,details) values($1,$2,$3,$4,$5,$6,$7::jsonb)",
    [
      result.id,
      result.status,
      u.id,
      event,
      old?.starts || null,
      result.starts,
      JSON.stringify(details),
    ],
  );
  await audit((event === "status" ? result.status : event) + " #" + result.id);
  return [200, { id: result.id }];
}
