import { validTrialPost } from "./trial-origin.mjs";
import { recovery } from "./recovery.js";
import type { PGlite } from "@electric-sql/pglite";
import { staff } from "./staff.js";
import { reports } from "./reports.js";
import { finance } from "./finance.js";
import { consent } from "./consent.js";
import { catalog } from "./catalog.js";
import { schedule } from "./schedule.js";
import { patients } from "./patients.js";
import sharp from "sharp";
import { defaults, valid } from "./preferences.js";
import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import express, { type Response, type Request } from "express";
import helmet from "helmet";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import * as oidc from "openid-client";
import { checkIn, database, board, hash } from "./db.js";
@Module({})
class Foundation {}
const demo = process.argv.includes("--demo");
const env = process.env;
if (
  env.NODE_ENV === "production" ||
  (demo && env.DATABASE_URL) ||
  (!demo && env.NODE_ENV !== "staging")
)
  throw Error("Only isolated demo or staging supported");
const port = Number(env.PORT || 4173);
const hosted = process.argv.includes("--render-trial");
const guest = hosted || process.argv.includes("--guest-trial");
if (
  hosted &&
  (!demo ||
    !process.argv.includes("--test-db") ||
    env.RENDER !== "true" ||
    !/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(
      env.RENDER_EXTERNAL_URL || "",
    ) ||
    !env.GUEST_PASSWORD ||
    env.GUEST_PASSWORD.length < 22 ||
    env.DEMO_PASSWORD ||
    env.CONSENT_KEY ||
    env.BACKUP_DIR ||
    env.BACKUP_KEY ||
    env.NODE_ENV !== "trial")
)
  throw Error("Isolated hosted trial configuration required");
const isolated =
  process.argv.includes("--private-trial") &&
  (port === 4176 || !!env.TRIAL_VERIFIER);
const check = env.TRIAL_VERIFIER;
if (isolated && (guest || !check || !/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(check)))
  throw Error("Isolated trial verifier required");
const trial = guest || process.argv.includes("--private-trial");
if (
  trial &&
  !hosted &&
  (!demo ||
    !process.argv.includes("--test-db") ||
    env.CODESPACES !== "true" ||
    !/^[a-z0-9-]+$/.test(env.CODESPACE_NAME || "") ||
    !(guest ? [4175] : isolated ? [4173, 4176] : [4173]).includes(port) ||
    env.DEMO_PASSWORD ||
    env.BACKUP_DIR ||
    env.BACKUP_KEY ||
    env.CONSENT_KEY)
)
  throw Error("Private synthetic Codespaces session required");
const origin = hosted
  ? env.RENDER_EXTERNAL_URL!
  : trial
    ? `https://${env.CODESPACE_NAME}-${port}.app.github.dev`
    : demo
      ? "http://127.0.0.1:" + port
      : env.ORIGIN!;
const token = () => randomBytes(32).toString("hex");
const salt = isolated ? check!.split(":")[0] : token();
const pass = hosted
  ? env.GUEST_PASSWORD!
  : guest
    ? randomBytes(16).toString("base64url")
    : demo
      ? env.DEMO_PASSWORD || token().slice(0, 18)
      : "";
const derive = (s: string) =>
  scryptSync(s, salt, 32, { N: 32768, maxmem: 67108864 });
const verifier = isolated
  ? Buffer.from(check!.split(":")[1], "hex")
  : derive(pass);
if (
  !demo &&
  (!origin?.startsWith("https://") ||
    new URL(origin).origin !== origin ||
    !env.CLIENT_SECRET ||
    !env.ISSUER?.startsWith("https://") ||
    !env.CLIENT_ID)
)
  throw Error("HTTPS and OIDC required");
const provider = demo
  ? null
  : await oidc.discovery(
      new URL(env.ISSUER!),
      env.CLIENT_ID!,
      env.CLIENT_SECRET!,
    );
if (provider) oidc.enableNonRepudiationChecks(provider);
const sessionCookie = demo && !trial ? "ma" : "__Host-ma";
const flowCookie = "__Host-ma-flow";
const sessionHash = (value: string) =>
  hash(demo ? value : JSON.stringify([env.ISSUER, env.CLIENT_ID, value]));
let local: PGlite | undefined;
const run = await database(demo, (db) => (local = db));
const backup = recovery(local, run);
if (process.argv.includes("--migrate")) process.exit(0);
const app = await NestFactory.create(Foundation, {
  logger: false,
  bodyParser: false,
});
const api: express.Express = app.getHttpAdapter().getInstance();
api.disable("x-powered-by");
api.use(
  helmet({
    strictTransportSecurity: !demo,
    contentSecurityPolicy: {
      directives: {
        upgradeInsecureRequests: demo ? null : [],
        "style-src": ["'self'"],
        "frame-ancestors": ["'none'"],
      },
    },
  }),
);
api.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (guest) res.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  if (
    (req.headers.host !== new URL(origin).host &&
      !(
        trial &&
        !hosted &&
        [`localhost:${port}`, `127.0.0.1:${port}`].includes(
          req.headers.host || "",
        )
      )) ||
    (req.method !== "GET" &&
      req.headers.origin !== origin &&
      !(
        trial &&
        !hosted &&
        req.method === "POST" &&
        validTrialPost(req.headers, port, origin)
      ))
  )
    return res.sendStatus(403);
  next();
});
api.post("/api/settings", express.json({ limit: "3mb" }));
api.post("/api/consent/upload", express.json({ limit: "7mb" }));
api.post("/api/consent/draft", express.json({ limit: "80kb" }));
api.post(
  ["/api/consent/issue", "/api/consent/preview"],
  express.json({ limit: "40kb" }),
);
api.post("/api/catalog/save", express.json({ limit: "3mb" }));
api.use(express.json({ limit: "16kb" }));
const options = {
  httpOnly: true,
  secure: !demo || trial,
  sameSite: "lax" as const,
  path: "/",
};
const read = (r: Request, k: string) =>
  r.headers.cookie
    ?.split(/;\s*/)
    .find((v) => v.startsWith(k + "="))
    ?.slice(k.length + 1) || "";
async function session(res: Response, sub: string, previous?: string) {
  const key = token();
  const success = await run(async (q) => {
    const [account] = await q(
      "select a.id from accounts a join employees e on e.id=a.employee where subject=$1 and a.active and e.active for share of a,e",
      [sub],
    );
    if (!account) {
      await q("insert into audit(event) values('identityDenied')");
      return false;
    }
    if (previous)
      await q("delete from sessions where hash=$1", [sessionHash(previous)]);
    await q(
      "delete from sessions where expires<now() or touched<now()-interval '15 minutes'",
    );
    await q(
      "insert into sessions(hash,account,csrf,expires) values($1,$2,$3,now()+interval '8 hours')",
      [sessionHash(key), account.id, token()],
    );
    await q("insert into audit(actor,event) values($1,'login')", [account.id]);
    return true;
  });
  if (!success) return res.sendStatus(403);
  res.cookie(sessionCookie, key, { ...options, maxAge: 8 * 3600 * 1000 });
  return demo ? res.json({ ok: true }) : res.redirect("/");
}
let attempts = 0;
const flows = new Map<
  string,
  { verifier: string; nonce: string; time: number }
>();
setInterval(() => {
  attempts = 0;
  for (const [k, f] of flows) if (Date.now() - f.time > 300000) flows.delete(k);
}, 60000).unref();

const settingsSQL =
  "select revision,config,logo_png is not null as custom from clinic_settings where singleton";
const snapshot = (row: any) => ({
  ...row,
  config: { ...defaults, ...row.config },
});
api.get("/config", async (_, res) => {
  const { config, revision, custom } = snapshot(
    (await run((q) => q(settingsSQL, [])))[0],
  );
  const {
    size,
    offset,
    contrast,
    nameEn,
    nameAr,
    theme,
    language,
    primary,
    secondary,
    paper,
    surface,
  } = config;
  res.json({
    demo,
    guest,
    revision,
    custom,
    config: {
      size,
      offset,
      contrast,
      nameEn,
      nameAr,
      theme,
      language,
      primary,
      secondary,
      paper,
      surface,
    },
  });
});
api.get("/brand.png", async (_, res) => {
  const [row] = await run((q) =>
    q("select logo_png from clinic_settings where singleton", []),
  );
  if (!row.logo_png) return res.sendStatus(404);
  res.type("png").send(Buffer.from(row.logo_png));
});

if (demo) {
  api.post("/login", async (req, res) => {
    if (++attempts > 12) return res.sendStatus(429);
    if (
      typeof req.body?.password !== "string" ||
      !timingSafeEqual(derive(req.body.password), verifier)
    ) {
      await run((q) => q("insert into audit(event) values('denied')"));
      return res.sendStatus(401);
    }
    if (guest) {
      if (req.body.role !== "manager") return res.sendStatus(403);
      return session(res, "demo-manager", read(req, sessionCookie));
    }
    if (req.body.role === "staff") {
      if (
        typeof req.body.subject !== "string" ||
        !/^staff-[a-z0-9_-]{2,40}$/.test(req.body.subject)
      )
        return res.sendStatus(403);
      return session(res, req.body.subject);
    }
    if (
      !["manager", "reception", "director", "reviewer", "accountant"].includes(
        req.body.role,
      )
    )
      return res.sendStatus(403);
    return session(
      res,
      req.body.role === "accountant"
        ? "demo-accountant"
        : req.body.role === "director"
          ? "demo-director"
          : req.body.role === "reviewer"
            ? "demo-reviewer"
            : req.body.role === "manager"
              ? "demo-manager"
              : "demo-reception",
    );
  });
} else if (provider) {
  const redirect_uri = origin + "/callback";
  api.get("/login", async (_, res) => {
    if (++attempts > 60) return res.sendStatus(429);
    const verifier = oidc.randomPKCECodeVerifier(),
      state = token(),
      nonce = token();
    flows.set(state, { verifier, nonce, time: Date.now() });
    res.cookie(flowCookie, state, { ...options, maxAge: 300000 });
    res.redirect(
      oidc.buildAuthorizationUrl(provider, {
        redirect_uri,
        scope: "openid",
        nonce,
        state,
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
        code_challenge_method: "S256",
        acr_values: "2",
        prompt: "login",
        max_age: "300",
      }).href,
    );
  });
  api.get("/callback", async (req, res) => {
    const state = read(req, flowCookie),
      flow = flows.get(state);
    flows.delete(state);
    res.clearCookie(flowCookie, options);
    const reject = async () => {
      await run((q) => q("insert into audit(event) values('mfaDenied')"));
      return res.status(403).send("Sign-in declined / تعذر تسجيل الدخول");
    };
    if (!flow || Date.now() - flow.time > 300000) return reject();
    let subject: string;
    try {
      const tokens = await oidc.authorizationCodeGrant(
        provider,
        new URL(origin + req.originalUrl),
        {
          pkceCodeVerifier: flow.verifier,
          expectedState: state,
          expectedNonce: flow.nonce,
          idTokenExpected: true,
          maxAge: 300,
        },
      );
      const claims = tokens.claims();
      const now = Math.floor(Date.now() / 1000);
      if (
        !claims ||
        claims.acr !== "2" ||
        !Array.isArray(claims.amr) ||
        !claims.amr.includes("pwd") ||
        !claims.amr.includes("otp") ||
        typeof claims.auth_time !== "number" ||
        claims.auth_time > now + 30 ||
        claims.auth_time < now - 300 ||
        claims.iat > now + 30 ||
        claims.exp <= now ||
        !claims.sub
      )
        return reject();
      subject = claims.sub;
    } catch {
      return reject();
    }
    return session(res, subject, read(req, sessionCookie));
  });
}
api.use("/api", async (req, res) => {
  const key = sessionHash(read(req, sessionCookie));
  const [status, value] = await run(async (q): Promise<[number, unknown]> => {
    // Serialize access changes before session locks, including session revocation.
    const staffPath = req.method === "POST" && req.path.startsWith("/staff/");
    if (staffPath)
      await q("select revision from access_state where singleton for update");
    const [u] = await q(
      `select a.id,e.name,e.job_title job,s.csrf,array(select permission from effective_permissions where id=a.id) rights from sessions s join accounts a on a.id=s.account join employees e on e.id=a.employee where s.hash=$1 and a.active and e.active and s.expires>now() and s.touched>now()-interval '15 minutes' for update of s`,
      [key],
    );
    if (!u) return [401, null];
    if (req.method === "POST" && req.headers["x-csrf"] !== u.csrf)
      return [403, null];
    const action = req.method + " " + req.path;
    const audit = (event: string) =>
      q("insert into audit(actor,event) values($1,$2)", [u.id, event]);

    if (staffPath) return staff(q, u, req.path.slice(7), req.body, audit);
    if (action === "POST /backup/status" && u.rights.includes("backup.view")) {
      return [200, await backup.status(q)];
    }
    if (
      action === "POST /backup/run" &&
      u.rights.includes("backup.view") &&
      u.rights.includes("backup.run") &&
      backup.enabled
    ) {
      await audit("backupRequested");
      return [202, u.id];
    }
    if (req.method === "POST" && req.path.startsWith("/reports/"))
      return reports(q, u, req.path.slice(9), req.body, audit);
    if (req.method === "POST" && req.path.startsWith("/finance/"))
      return finance(q, u, req.path.slice(9), req.body, audit);
    if (req.method === "POST" && req.path.startsWith("/consent/"))
      return consent(q, u, req.path.slice(9), req.body, audit);
    if (
      action === "GET /board" &&
      !(u.rights.includes("daily.view") && u.rights.includes("patient.view"))
    ) {
      const [{ today }] = await q(
        "select to_char(now() at time zone 'Asia/Dubai','YYYY-MM-DD') today",
      );
      const prefs = u.rights.includes("settings.manage")
        ? snapshot((await q(settingsSQL, []))[0])
        : undefined;
      return [
        200,
        {
          ...u,
          today,
          prefs,
          limited: true,
          financeOnly: u.rights.includes("finance.view"),
          patients: [],
        },
      ];
    }
    if (req.method === "POST" && req.path.startsWith("/catalog/"))
      return catalog(q, u, req.path, req.body, audit);
    if (req.method === "POST" && req.path.startsWith("/schedule/"))
      return schedule(q, u, req.path, req.body, audit);
    if (req.path.startsWith("/patients/"))
      return patients(q, u, action, req.body, audit);
    if (action === "POST /settings" && u.rights.includes("settings.manage")) {
      const { config, revision, upload } = req.body || {};
      if (!valid(config) || !Number.isSafeInteger(revision)) return [400, null];
      let png: Buffer | null = null;
      if (upload !== undefined && upload !== null) {
        if (
          typeof upload !== "string" ||
          !upload.startsWith("data:image/png;base64,")
        )
          return [400, null];
        try {
          const bytes = Buffer.from(upload.split(",")[1], "base64");
          if (bytes.length > 2097152) return [400, null];
          const image = sharp(bytes, { limitInputPixels: 16000000 });
          const meta = await image.metadata();
          if (meta.format !== "png" || (meta.pages || 1) !== 1)
            return [400, null];
          png = await image
            .resize({
              width: 1200,
              height: 1200,
              fit: "inside",
              withoutEnlargement: true,
            })
            .png()
            .toBuffer();
        } catch {
          return [400, null];
        }
      }
      const [saved] = await q(
        "update clinic_settings set config=$1::jsonb,revision=revision+1,changed_by=$2,changed_at=now(),logo_png=case when $3 then $4::bytea else logo_png end where singleton and revision=$5 returning revision,config,logo_png is not null as custom",
        [JSON.stringify(config), u.id, upload !== undefined, png, revision],
      );
      if (!saved) return [409, null];
      await audit("settings #" + saved.revision);
      return [200, snapshot(saved)];
    }
    if (action === "POST /logout") {
      await q("delete from sessions where hash=$1", [key]);
      await audit("logout");
      res.clearCookie(sessionCookie, options);
      return [200, true];
    }
    if (action === "POST /touch") {
      await q("update sessions set touched=now() where hash=$1", [key]);
      return [200, true];
    }
    if (action === "GET /audit" && u.rights.includes("audit.view"))
      return [
        200,
        await q(
          "select at,event,e.name from audit l left join accounts a on a.id=l.actor left join employees e on e.id=a.employee order by l.id desc limit 100",
        ),
      ];
    if (u.rights.includes("daily.view") && u.rights.includes("patient.view")) {
      if (action === "GET /board") {
        await audit("board");
        const prefs = snapshot((await q(settingsSQL, []))[0]);
        if (!u.rights.includes("settings.manage"))
          for (const k of ["phone", "email", "address"]) delete prefs.config[k];
        return [
          200,
          {
            ...u,
            prefs,
            rules: (
              await q(
                "select revision,required from registration_rules where singleton",
              )
            )[0],
            ...(await board(q)),
          },
        ];
      }
      if (
        action === "POST /checkin" &&
        u.rights.includes("checkin") &&
        Number.isSafeInteger(req.body?.id)
      ) {
        return checkIn(q, u.id, req.body.id, req.body.revision, audit);
      }
    }
    await audit("denied");
    return [403, null];
  });
  if (status === 202 && req.path === "/backup/run") {
    const ok = await backup.job(Number(value));
    res.status(ok ? 200 : 409).json({ ok });
    return;
  }
  res.status(status).json(value);
});
api.use(express.static("dist/www"));
api.use(
  (
    _err: unknown,
    _req: Request,
    res: Response,
    _next: express.NextFunction,
  ) => {
    res.sendStatus(500);
  },
);
await backup.start();
await app.listen(port, hosted ? "0.0.0.0" : "127.0.0.1");
console.log(origin);
if (isolated) {
  setTimeout(() => process.exit(0), 8 * 3600_000).unref();
  console.log("Private synthetic trial ready (8 hours)");
} else if (hosted) console.log("Synthetic trial ready");
else if (guest) {
  setTimeout(() => process.exit(0), 4 * 60 * 60 * 1000).unref();
  console.log("Guest manager password (4h max):", pass);
} else if (demo && !env.DEMO_PASSWORD)
  console.log("Temporary local demo password:", pass);
