import { useEffect, useState } from "react";
import {
  UserPlus,
  PenLine,
  ShieldCheck,
  Plus,
  RefreshCw,
  Search,
  LogOut,
} from "lucide-react";
type Member = {
  id: number;
  name: string;
  job: string;
  account: number | null;
  roles: string[];
  enabled: boolean;
  active: boolean;
  self: boolean;
  editable: boolean;
  sessions: number;
};
type Role = {
  name: string;
  rights: string[];
  assignable: boolean;
  members: number;
};
type Change = {
  revision: number;
  actor: string;
  event: string;
  employee: number;
  role: string;
  stamp: string;
  revoked: number;
  prior: any;
  changes: any;
};
type Data = {
  revision: number;
  demo: boolean;
  roles: Role[];
  employees: Member[];
  permissions: string[];
  history: Change[];
};
type Props = {
  api: (p: string, b: object) => Promise<any>;
  t: (s: string) => string;
  rights: string[];
  tab: string;
};
const empty: Member = {
  id: 0,
  name: "",
  job: "",
  account: null,
  roles: [],
  enabled: false,
  active: true,
  self: false,
  editable: true,
  sessions: 0,
};
const reserved = ["file.download", "patient.edit"];
export function Staff({ api, t, rights, tab }: Props) {
  const [d, D] = useState<Data>(),
    [employee, U] = useState<Member>(),
    [role, R] = useState<Role>(),
    [chosen, C] = useState<string[]>([]),
    [newLogin, N] = useState(false),
    [search, Q] = useState(""),
    [busy, B] = useState(false),
    [notice, M] = useState("");
  const owner = rights.includes("roles.manage");
  const name = (r: string) =>
    t("role." + r) === "role." + r ? r : t("role." + r);
  const grant = (k: string) => t("perm." + k);
  function close() {
    U(undefined);
    R(undefined);
    C([]);
    N(false);
    Q("");
    M("");
  }
  async function load() {
    D(await api("/api/staff/list", {}));
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    B(true);
    M("");
    try {
      await fn();
    } catch (e: any) {
      M(
        ["staffDuplicate", "staffInvalid", "staffStale", "denied"].includes(
          e.message,
        )
          ? e.message
          : "error",
      );
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    void run(load);
  }, []);
  function save(path: string, params: object) {
    const affected = path === "revoke" || employee?.account || role?.members;
    const self =
      role && d?.employees.some((x) => x.self && x.roles.includes(role.name));
    if (
      affected &&
      !window.confirm(
        t(path === "revoke" ? "staffRevokeConfirm" : "staffAffected") +
          (self ? " " + t("staffLogoutWarn") : ""),
      )
    )
      return;
    void run(async () => {
      const result = await api("/api/staff/" + path, {
        ...params,
        revision: d?.revision,
      });
      if (result.logout) {
        location.reload();
        return;
      }
      close();
      await load();
      M("saved");
    });
  }
  const toggle = (key: string) =>
    C(
      chosen.includes(key) ? chosen.filter((k) => k !== key) : [...chosen, key],
    );
  const searchbox = (k: string) => (
    <div className="search">
      <Search />
      <input
        type="search"
        aria-label={t(k)}
        placeholder={t(k)}
        value={search}
        onChange={(e) => Q(e.target.value)}
      />
    </div>
  );
  const matches = (s: string) =>
    s.toLowerCase().includes(search.trim().toLowerCase());
  const actions = (
    <div className="patient-actions">
      <button type="button" onClick={close}>
        {t("cancel")}
      </button>
      <button className="primary">
        <ShieldCheck />
        {t("staffSave")}
      </button>
    </div>
  );
  const status = (on: boolean) => (
    <span className={"badge " + (on ? "" : "cancelled")}>
      {t(on ? "enabled" : "disabledItem")}
    </span>
  );
  const refresh = (
    <button
      type="button"
      aria-label={t("reload")}
      onClick={() => {
        close();
        void run(load);
      }}
    >
      <RefreshCw />
    </button>
  );
  const feedback = notice && (
    <div className="title" role={notice === "saved" ? "status" : "alert"}>
      {t(notice)}
      {refresh}
    </div>
  );
  if (!d) return <>{feedback || t("loading")}</>;
  const selected = d.roles.filter((x) => chosen.includes(x.name));
  const grants = [...new Set(selected.flatMap((x) => x.rights))].sort();
  const list = d.employees.filter((x) =>
    matches([x.name, x.id, x.job, ...x.roles.map(name)].join(" ")),
  );
  const historyText = (x: any) =>
    !x
      ? "—"
      : Array.isArray(x)
        ? x.map(grant).join(" · ") || "—"
        : x.roles
          ? [
              t(x.active ? "enabled" : "disabledItem"),
              t(
                !x.account
                  ? "staffEmpty"
                  : x.enabled
                    ? "staffLogin"
                    : "disabledItem",
              ),
              ...x.roles.map(name),
            ].join(" · ")
          : "—";
  return (
    <div className="staff">
      {feedback}
      <fieldset disabled={busy}>
        {employee ? (
          <form
            className="patient-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              save("employee", {
                id: employee.id || undefined,
                name: f.get("displayName"),
                job: f.get("job"),
                active: f.has("active"),
                enabled: f.has("enabled"),
                subject: f.get("subject") || "",
                roles: chosen,
              });
            }}
          >
            <section className="box">
              <div className="title">
                <h2>{t(employee.id ? "staffEdit" : "staffAdd")}</h2>
                {employee.id > 0 && <b>#{employee.id}</b>}
              </div>
              <div className="inputs">
                <label>
                  {t("staffName")}
                  <input
                    name="displayName"
                    required
                    maxLength={100}
                    defaultValue={employee.name}
                  />
                </label>
                <label>
                  {t("staffJob")}
                  <input
                    name="job"
                    maxLength={80}
                    defaultValue={employee.job}
                  />
                </label>
              </div>
              <div className="staff-row">
                <label>
                  <input
                    name="active"
                    type="checkbox"
                    defaultChecked={employee.active}
                  />
                  {t("staffStatus")}
                </label>
                {!employee.account && (
                  <label>
                    <input
                      type="checkbox"
                      name="create"
                      checked={newLogin}
                      onChange={(e) => {
                        N(e.target.checked);
                        C([]);
                      }}
                    />
                    {t("staffNewAccount")}
                  </label>
                )}
                {(employee.account || newLogin) && (
                  <label>
                    <input
                      name="enabled"
                      type="checkbox"
                      defaultChecked={!!employee.enabled}
                    />
                    {t("staffLogin")}
                  </label>
                )}
              </div>
              {newLogin && (
                <>
                  <div className="inputs">
                    <label>
                      {t(d.demo ? "staffDemoId" : "staffSubject")}
                      <input
                        dir="ltr"
                        name="subject"
                        required
                        autoComplete="off"
                        maxLength={d.demo ? 46 : 255}
                      />
                    </label>
                  </div>
                  <p>
                    {d.demo && t("staffIdNote")} {t("staffLink")}
                  </p>
                </>
              )}
            </section>
            {(employee.account || newLogin) && (
              <section className="box">
                <h2>{t("staffRoles")}</h2>
                <p>{t("staffPermissionNote")}</p>
                <div className="staff-grid">
                  {d.roles
                    .filter((x) => x.assignable)
                    .map((x) => (
                      <label key={x.name}>
                        <input
                          name="roleChoice"
                          type="checkbox"
                          checked={chosen.includes(x.name)}
                          value={x.name}
                          onChange={() => toggle(x.name)}
                        />
                        {name(x.name)}
                      </label>
                    ))}
                </div>
                <details open>
                  <summary>
                    {t("staffAccess")} · {grants.length}
                  </summary>
                  <div className="staff-row">
                    {grants.map((k) => (
                      <span className="badge" key={k}>
                        {grant(k)}
                      </span>
                    ))}
                  </div>
                </details>
              </section>
            )}
            {actions}
          </form>
        ) : role ? (
          <form
            className="patient-form"
            onSubmit={(e) => {
              e.preventDefault();
              save("role", {
                create: !role.name,
                name:
                  role.name || new FormData(e.currentTarget).get("roleName"),
                rights: chosen,
              });
            }}
          >
            <section className="box">
              <div className="title">
                <h2>{role.name ? name(role.name) : t("staffAddRole")}</h2>
                <b>
                  {role.members} · {t("staffUsers")}
                </b>
              </div>
              {!role.name && (
                <div className="inputs">
                  <label>
                    {t("staffRole")}
                    <input name="roleName" required maxLength={54} />
                  </label>
                </div>
              )}
              {searchbox("staffSearch")}
              <div className="title">
                <h2>
                  {t("staffGrants")} · {chosen.length}
                </h2>
              </div>
              <div className="staff-grid">
                {d.permissions
                  .filter(
                    (k) =>
                      k !== "roles.manage" &&
                      !reserved.includes(k) &&
                      matches(grant(k) + " " + k),
                  )
                  .map((k) => (
                    <label key={k}>
                      <input
                        type="checkbox"
                        name="grant"
                        value={k}
                        checked={chosen.includes(k)}
                        onChange={() => toggle(k)}
                      />
                      {grant(k)}
                    </label>
                  ))}
              </div>
              {actions}
            </section>
          </form>
        ) : tab === "staff" ? (
          <section className="box">
            <div className="title">
              <h2>
                {t("staff")} <b>{list.length}</b>
              </h2>
              <div className="staff-row">
                {refresh}
                <button
                  className="primary"
                  onClick={() => {
                    close();
                    U(empty);
                  }}
                >
                  <UserPlus />
                  {t("staffAdd")}
                </button>
              </div>
            </div>
            {searchbox("staffFind")}
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "user",
                      "staffRoles",
                      "staffAccount",
                      "staffSessions",
                    ].map((k) => (
                      <th key={k}>{t(k)}</th>
                    ))}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {list.map((x) => (
                    <tr key={x.id}>
                      <td>
                        <strong>{x.name}</strong>
                        <em>
                          #{x.id} · {x.job || t("user")}{" "}
                          {!x.active && t("disabledItem")}
                        </em>
                      </td>
                      <td>
                        <div className="staff-tags">
                          {x.roles.map((k) => (
                            <span key={k}>{name(k)}</span>
                          ))}
                        </div>
                      </td>
                      <td>
                        {x.account
                          ? status(x.enabled && x.active)
                          : t("staffEmpty")}
                      </td>
                      <td>{x.sessions}</td>
                      <td>
                        {x.editable ? (
                          <div className="staff-row">
                            <button
                              onClick={() => {
                                close();
                                U(x);
                                C(x.roles);
                              }}
                            >
                              <PenLine />
                              {t("editItem")}
                            </button>
                            {x.sessions > 0 && (
                              <button
                                title={t("staffRevoke")}
                                aria-label={t("staffRevoke")}
                                onClick={() => save("revoke", { id: x.id })}
                              >
                                <LogOut />
                              </button>
                            )}
                          </div>
                        ) : (
                          <small>
                            {t(x.self ? "staffSelf" : "staffLocked")}
                          </small>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!list.length && <p>{t("empty")}</p>}
            </div>
          </section>
        ) : tab === "accessRoles" ? (
          <section className="box">
            <div className="title">
              <h2>{t(tab)}</h2>
              {owner && (
                <button
                  className="primary"
                  onClick={() => {
                    close();
                    R({ name: "", rights: [], members: 0, assignable: true });
                  }}
                >
                  <Plus />
                  {t("staffAddRole")}
                </button>
              )}
            </div>
            {d.roles.map((x) => (
              <div className="staff-role" key={x.name}>
                <details>
                  <summary>{name(x.name)}</summary>
                  <div className="staff-row">
                    {x.rights.map((k) => (
                      <span className="badge" key={k}>
                        {grant(k)}
                      </span>
                    ))}
                  </div>
                </details>
                <span>
                  {x.members} · {t("staffUsers")}
                </span>
                <span>
                  {x.rights.length} · {t("staffGrants")}
                </span>
                {owner && x.assignable ? (
                  <button
                    onClick={() => {
                      close();
                      R(x);
                      C(x.rights);
                    }}
                  >
                    <PenLine />
                    {t("editItem")}
                  </button>
                ) : (
                  <small>{t("staffLocked")}</small>
                )}
              </div>
            ))}
          </section>
        ) : (
          <section className="box">
            <div className="title">
              <h2>{t(tab)}</h2>
              {refresh}
            </div>
            {d.history.map((x) => (
              <details className="staff-event" key={x.revision}>
                <summary>
                  #{x.revision} · {x.stamp} · {x.actor} ·{" "}
                  {x.role
                    ? name(x.role)
                    : t(x.event === "revoke" ? "staffRevoke" : "user") +
                      " #" +
                      x.employee}
                </summary>
                <p>
                  {t("staffBefore")} — {historyText(x.prior)}
                </p>
                <p>
                  {t("staffAfter")} — {historyText(x.changes)}
                </p>
                <p>
                  {t("staffEnded")} · {x.revoked}
                </p>
              </details>
            ))}
            {!d.history.length && <p>{t("empty")}</p>}
          </section>
        )}
      </fieldset>
    </div>
  );
}
