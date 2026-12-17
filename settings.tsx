import React, { useState } from "react";
import { ArrowUp, ArrowDown, Save, ImagePlus, Undo2 } from "lucide-react";
import { defaults, valid, type Pref, type Snapshot } from "./preferences.js";
export function Brand({
  data,
  src,
  ar,
}: {
  data: Snapshot;
  src?: string | null;
  ar: boolean;
}) {
  const c = data.config,
    custom = src === undefined ? data.custom : !!src;
  return (
    <div
      className={"logo " + (c.contrast ? "contrast" : "")}
      style={{
        transform: "translateX(" + c.offset + "%) scale(" + c.size / 100 + ")",
      }}
    >
      <img
        className={custom ? "custom" : ""}
        src={src || (custom ? "/brand.png?v=" + data.revision : "/logo.png")}
        alt={ar ? c.nameAr : c.nameEn}
      />
    </div>
  );
}
type Props = {
  saved: Snapshot;
  t: (k: string) => string;
  ar: boolean;
  save: (p: object) => Promise<Snapshot>;
};
export function Editor({ saved, t, ar, save }: Props) {
  const [base, reset] = useState(saved),
    [c, update] = useState(saved.config),
    [upload, file] = useState<string | null>(),
    [status, message] = useState(""),
    [busy, lock] = useState(false);
  const stale = base.revision !== saved.revision;
  function patch(x: Partial<Pref>) {
    message("");
    update({ ...c, ...x });
  }
  function restore(x: Snapshot) {
    reset(x);
    update(x.config);
    file(undefined);
    message("");
  }
  const inputs = (keys: (keyof Pref)[], type = "text") =>
    keys.map((k) => (
      <label key={k}>
        {t(k)}
        <input
          type={k === "email" ? "email" : type}
          name={k}
          maxLength={k.startsWith("branch") ? 32 : 160}
          value={String(c[k])}
          onChange={(e) => patch({ [k]: e.target.value })}
        />
      </label>
    ));
  function move(i: number, n: number) {
    const order = c.order.slice();
    [order[i], order[n]] = [order[n], order[i]];
    patch({ order });
  }
  return (
    <div className="editor">
      <div className="actions">
        <strong role="status">
          {stale
            ? t("conflict")
            : status
              ? t(status)
              : !valid(c)
                ? t("invalid")
                : t("shared")}
        </strong>
        <button onClick={() => restore(saved)}>
          <Undo2 />
          {t(stale ? "reload" : "discard")}
        </button>
        <button
          className="primary"
          disabled={!valid(c) || busy || stale}
          onClick={async () => {
            lock(true);
            try {
              const result = await save({
                config: c,
                revision: base.revision,
                upload,
              });
              restore(result);
              message("saved");
            } catch {
              message("error");
            } finally {
              lock(false);
            }
          }}
        >
          <Save />
          {t("apply")}
        </button>
      </div>
      <fieldset disabled={busy}>
        <section className="box">
          <h2>{t("branding")}</h2>
          <div className="samples">
            {["light", "dark"].map((theme) => (
              <div
                key={theme}
                data-sample={theme}
                style={{
                  backgroundColor: theme === "dark" ? c.surface : "#fff",
                }}
              >
                <Brand data={{ ...base, config: c }} src={upload} ar={ar} />
              </div>
            ))}
          </div>
          <div className="tools">
            <label className="pick">
              <ImagePlus />
              {t("replace")}
              <input
                aria-label={t("replace")}
                type="file"
                accept="image/png"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  if (f.type !== "image/png" || f.size > 2097152) {
                    message("invalidPNG");
                    return;
                  }
                  lock(true);
                  try {
                    const reader = new FileReader();
                    const url = await new Promise<string>((ok, no) => {
                      reader.onload = () => ok(String(reader.result));
                      reader.onerror = no;
                      reader.readAsDataURL(f);
                    });
                    const img = new Image();
                    img.src = url;
                    await img.decode();
                    if (img.width * img.height > 16000000) throw Error();
                    file(url);
                    message("");
                  } catch {
                    message("invalidPNG");
                  } finally {
                    lock(false);
                  }
                }}
              />
            </label>
            <button
              onClick={() => {
                file(null);
                patch({ size: 100, offset: 0, contrast: true });
              }}
            >
              {t("original")}
            </button>
          </div>
          <div className="fields">
            {(["size", "offset"] as const).map((k) => (
              <label key={k}>
                {t(k)} · {c[k]}%
                <input
                  name={k}
                  type="range"
                  min={k === "size" ? 50 : -15}
                  max={k === "size" ? 115 : 15}
                  value={c[k]}
                  onChange={(e) => patch({ [k]: +e.target.value })}
                />
              </label>
            ))}
          </div>
          <label>
            <input
              type="checkbox"
              checked={c.contrast}
              onChange={(e) => patch({ contrast: e.target.checked })}
            />
            {t("contrast")}
          </label>
        </section>
        <section className="box">
          <h2>{t("identity")}</h2>
          <div className="fields">
            {inputs([
              "nameEn",
              "nameAr",
              "branchEn",
              "branchAr",
              "phone",
              "email",
              "address",
            ])}
          </div>
        </section>
        <section className="box">
          <h2>{t("appearance")}</h2>
          <div className="fields">
            {inputs(["primary", "secondary", "paper", "surface"], "color")}
            {inputs(["welcomeEn", "welcomeAr"])}
            {(["language", "theme"] as const).map((k) => (
              <label key={k}>
                {t(k + "Default")}
                <select
                  value={c[k]}
                  onChange={(e) => patch({ [k]: e.target.value })}
                >
                  {(k === "theme" ? ["light", "dark"] : ["en", "ar"]).map(
                    (x) => (
                      <option key={x} value={x}>
                        {t(x)}
                      </option>
                    ),
                  )}
                </select>
              </label>
            ))}
          </div>
          <button
            onClick={() =>
              patch({
                primary: defaults.primary,
                secondary: defaults.secondary,
                paper: defaults.paper,
                surface: defaults.surface,
              })
            }
          >
            {t("resetColors")}
          </button>
        </section>
        <section className="box">
          <h2>{t("board")}</h2>
          <label>
            {t("refresh")} · {c.refresh}
            <input
              type="range"
              min={5}
              max={120}
              value={c.refresh}
              onChange={(e) => patch({ refresh: +e.target.value })}
            />
          </label>
          {c.order.map((k, i) => (
            <div key={k} className="sort">
              <strong>{t(k)}</strong>
              <button
                aria-label={t("up") + " " + t(k)}
                disabled={!i}
                onClick={() => move(i, i - 1)}
              >
                <ArrowUp />
              </button>
              <button
                aria-label={t("down") + " " + t(k)}
                disabled={i === c.order.length - 1}
                onClick={() => move(i, i + 1)}
              >
                <ArrowDown />
              </button>
            </div>
          ))}
          <button onClick={() => patch({ order: defaults.order })}>
            {t("defaultOrder")}
          </button>
        </section>
      </fieldset>
    </div>
  );
}
