import { useEffect, useState } from "react";
import { DatabaseBackup, RefreshCw, ShieldCheck } from "lucide-react";
type Job = {
  id: number;
  stamp: string;
  automatic: boolean;
  bytes: string;
  seconds: string;
  state: string;
  overdue: boolean;
  counts: Record<string, number>;
};
type State = { rows: Job[]; enabled: boolean; busy: boolean };
export function Backup({
  api,
  t,
  rights,
}: {
  api: (url: string, data: object) => Promise<any>;
  t: (k: string) => string;
  rights: string[];
}) {
  const [data, set] = useState<State>(),
    [busy, B] = useState(false),
    [error, E] = useState(false);
  async function refresh() {
    try {
      set(await api("/api/backup/status", {}));
      E(false);
    } catch {
      E(true);
    }
  }
  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, 30000);
    return () => clearInterval(timer);
  }, []);
  async function start() {
    B(true);
    try {
      await api("/api/backup/run", {});
    } catch {
      E(true);
    } finally {
      await refresh();
      B(false);
    }
  }
  const last = data?.rows.find((x) => x.state === "verified");
  const current = data?.rows[0];
  const status = !data?.enabled
    ? "off"
    : busy || data.busy
      ? "running"
      : !current
        ? "empty"
        : current.state === "verified" && current.overdue
          ? "late"
          : current.state;
  return (
    <div className="recovery">
      <section className="box">
        <div className="title">
          <h2>{t("backup")}</h2>
          <button aria-label={t("reload")} onClick={refresh}>
            <RefreshCw />
          </button>
        </div>
        {error && <p role="alert">{t("error")}</p>}
        {data && (
          <>
            <div className="recovery-head">
              <div>
                <span
                  className={
                    "badge " + (status === "verified" ? "" : "cancelled")
                  }
                >
                  {t("bk" + status)}
                </span>
                <p>{t("bkScope")}</p>
              </div>
              {data.enabled && rights.includes("backup.run") && (
                <button
                  className="primary"
                  disabled={busy || data.busy}
                  onClick={start}
                >
                  <DatabaseBackup />
                  {t("bkRun")}
                </button>
              )}
            </div>
            {last && (
              <>
                <div className="recovery-label">
                  <ShieldCheck />
                  {t("bkLast")} · {last.stamp}
                </div>
                <div className="rp-grid">
                  {Object.entries(last.counts)
                    .sort()
                    .map(([k, v]) => (
                      <div key={k}>
                        {t("bk_" + k)}
                        <strong>{v}</strong>
                      </div>
                    ))}
                </div>
              </>
            )}
            <p>{t(data.enabled ? "bkNote" : "bkDisabled")}</p>
          </>
        )}
      </section>
      <section className="box">
        <h2>{t("bkHistory")}</h2>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {["bkTime", "finType", "status", "bkSize", "bkDuration"].map(
                  (k) => (
                    <th key={k}>{t(k)}</th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {data?.rows.map((r) => (
                <tr key={r.id}>
                  <td dir="ltr">{r.stamp}</td>
                  <td>{t(r.automatic ? "bkAuto" : "bkManual")}</td>
                  <td>
                    <span
                      className={
                        "badge " + (r.state === "verified" ? "" : "cancelled")
                      }
                    >
                      {t("bk" + r.state)}
                    </span>
                  </td>
                  <td>
                    {r.bytes ? (+r.bytes / 1048576).toFixed(2) + " MiB" : "—"}
                  </td>
                  <td>{r.seconds || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
