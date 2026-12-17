import type { Query } from "./db.js";
const root = "Super Administrator";
const text = (x: unknown, max: number, optional = false) =>
  typeof x === "string" &&
  x.length <= max &&
  (optional || x.trim().length > 0) &&
  !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x);
const unique = (v: any): v is string[] =>
  Array.isArray(v) &&
  v.length <= 100 &&
  v.every((x) => typeof x === "string") &&
  new Set(v).size === v.length;
const demo = process.argv.includes("--demo");
const rolesSQL = `select r.name,array(select permission from grants_map where role=r.name order by permission) rights,
(select count(*)::int from memberships where role=r.name) members from roles r order by r.name`;
const staffSQL = `select e.id,e.name,e.job_title job,e.active,a.id account,a.active enabled,
array(select role from memberships where account=a.id order by role) roles,
(select count(*)::int from sessions s where s.account=a.id and s.expires>now() and s.touched>now()-interval '15 minutes') sessions
from employees e left join accounts a on a.employee=e.id`;
type Role = { name: string; rights: string[]; members: number };
type Staff = {
  id: number;
  name: string;
  job: string;
  active: boolean;
  account: number | null;
  enabled: boolean | null;
  roles: string[];
  sessions: number;
};
export async function staff(
  q: Query,
  u: { id: number; rights: string[] },
  path: string,
  b: any,
  audit: (event: string) => Promise<any>,
): Promise<[number, unknown]> {
  const has = (k: string) => u.rights.includes(k);
  const deny = async (): Promise<[number, null]> => {
    await audit("staffDenied");
    return [403, null];
  };
  const fail = (reason = "staffInvalid"): [number, object] => [409, { reason }];
  if (!has("users.manage")) return deny();
  const owner = has("roles.manage");
  const [{ revision }] = await q(
    "select revision from access_state where singleton for update",
  );
  if (!b || (path !== "list" && revision !== b.revision))
    return fail("staffStale");
  const roles: Role[] = await q(rolesSQL);
  const known = new Map(roles.map((r) => [r.name, r]));
  const safeRole = (name: string) => {
    const role = known.get(name);
    return (
      !!role &&
      name !== root &&
      (owner ||
        role.rights.every(
          (k) => k !== "users.manage" && k !== "roles.manage" && has(k),
        ))
    );
  };
  const editable = (x: Staff) => x.account !== u.id && x.roles.every(safeRole);
  const permissions = (
    await q("select code from permissions order by code")
  ).map((x) => x.code);
  if (path === "list") {
    const employees: Staff[] = await q(
      staffSQL + " order by e.active desc,e.name,e.id",
    );
    const history =
      owner || has("audit.view")
        ? await q(
            `select h.revision,h.event,h.employee,h.role_name role,h.revoked,e.name actor,to_char(h.at at time zone 'Asia/Dubai','YYYY-MM-DD HH24:MI') stamp,h.before_state prior,h.after_state changes from access_history h join accounts a on a.id=h.actor join employees e on e.id=a.employee order by h.revision desc limit 100`,
          )
        : [];
    return [
      200,
      {
        revision,
        demo,
        employees: employees.map((x) => ({
          ...x,
          self: x.account === u.id,
          editable: editable(x),
        })),
        roles: roles.map((r) => ({ ...r, assignable: safeRole(r.name) })),
        permissions,
        history,
      },
    ];
  }
  async function finish(
    employee: number | null,
    role: string | null,
    prior: unknown,
    after: unknown,
    accounts: number[],
  ): Promise<[number, unknown]> {
    const revoked = accounts.length
      ? (
          await q(
            "delete from sessions where account=any($1::int[]) returning account",
            [accounts],
          )
        ).length
      : 0;
    await q("update access_state set revision=revision+1 where singleton");
    await q(
      "insert into access_history(revision,actor,event,employee,role_name,before_state,after_state,revoked) values($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8)",
      [
        revision + 1,
        u.id,
        path,
        employee,
        role,
        JSON.stringify(prior),
        JSON.stringify(after),
        revoked,
      ],
    );
    await audit(
      "staffChange #" + (revision + 1) + " · " + path + " · " + revoked,
    );
    return [200, { id: employee, revoked, logout: accounts.includes(u.id) }];
  }
  if (path === "role") {
    if (!owner) return deny();
    if (
      !text(b.name, 54) ||
      !unique(b.rights) ||
      b.rights.some((x: string) => !permissions.includes(x)) ||
      typeof b.create !== "boolean"
    )
      return fail();
    const name = b.name.trim(),
      prior = known.get(name);
    if (name === root || b.rights.includes("roles.manage")) return deny();
    if (b.create) {
      if (
        !(
          await q(
            "insert into roles(name) values($1) on conflict do nothing returning name",
            [name],
          )
        ).length
      )
        return fail("staffDuplicate");
    } else if (!prior) return fail();
    const affected = await q("select account from memberships where role=$1", [
      name,
    ]);
    await q("delete from grants_map where role=$1", [name]);
    if (b.rights.length)
      await q(
        "insert into grants_map(role,permission) select $1,unnest($2::text[])",
        [name, b.rights],
      );
    return finish(
      null,
      name,
      prior?.rights || [],
      b.rights,
      affected.map((x) => x.account),
    );
  }
  if (path !== "employee" && path !== "revoke") return fail();
  if (
    b.id !== undefined &&
    (!Number.isInteger(b.id) || b.id < 1 || b.id > 2147483647)
  )
    return fail();
  const old: Staff | undefined = b.id
    ? (await q(staffSQL + " where e.id=$1 for update of e", [b.id]))[0]
    : undefined;
  if (b.id && !old) return fail();
  if (old && !editable(old)) return deny();
  if (path === "revoke") {
    if (!old?.account) return fail();
    return finish(old.id, null, null, {}, [old.account]);
  }
  if (
    !text(b.name, 100) ||
    !text(b.job, 80, true) ||
    typeof b.active !== "boolean" ||
    typeof b.enabled !== "boolean" ||
    !unique(b.roles)
  )
    return fail();
  if (b.roles.some((r: string) => !safeRole(r))) return deny();
  if (old?.account && b.subject) return fail();
  const subject = b.subject ?? "";
  if (
    !text(subject, 255, true) ||
    subject !== subject.trim() ||
    (demo && subject && !/^staff-[a-z0-9_-]{2,40}$/.test(subject))
  )
    return fail();
  if (!old?.account && !subject && (b.enabled || b.roles.length)) return fail();
  if (b.enabled && !b.roles.length) return fail();
  if (
    subject &&
    (await q("select id from accounts where subject=$1", [subject])).length
  )
    return fail("staffDuplicate");
  const args = [b.name.trim(), b.job.trim(), b.active];
  const [emp] = old
    ? await q(
        "update employees set name=$1,job_title=$2,active=$3 where id=$4 returning id",
        [...args, old.id],
      )
    : await q(
        "insert into employees(name,job_title,active) values($1,$2,$3) returning id",
        args,
      );
  let account = old?.account;
  if (account)
    await q("update accounts set active=$1 where id=$2", [b.enabled, account]);
  else if (subject)
    account = (
      await q(
        "insert into accounts(employee,subject,active) values($1,$2,$3) returning id",
        [emp.id, subject, b.enabled],
      )
    )[0].id;
  if (account) {
    await q("delete from memberships where account=$1", [account]);
    if (b.roles.length)
      await q(
        "insert into memberships(account,role) select $1,unnest($2::text[])",
        [account, b.roles],
      );
  }
  const snapshot = (s: Staff) => ({
    account: s.account,
    active: s.active,
    enabled: s.enabled,
    roles: s.roles,
  });
  const [saved] = await q(staffSQL + " where e.id=$1", [emp.id]);
  return finish(
    emp.id,
    null,
    old ? snapshot(old) : null,
    snapshot(saved),
    account ? [account] : [],
  );
}
