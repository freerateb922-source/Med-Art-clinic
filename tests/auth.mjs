import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import pg from "pg";
const folder = process.env.MA_TEST_DIR;
assert.match(folder, /^\/tmp\/medart-pg\.[A-Za-z0-9]{8}$/);
assert.ok(!process.env.DATABASE_URL);
const host = "127.0.0.1",
  port = Number(process.env.MA_TEST_PORT);
const password = readFileSync(folder + "/pw", "utf8").trim();
const bootstrap = new pg.Client({
  host,
  port,
  password,
  user: "ma_test",
  database: "postgres",
});
await bootstrap.connect();
const query = async (sql, params) => (await bootstrap.query(sql, params)).rows;
const [version] = await query(
  "select current_setting('server_version') version,current_setting('data_directory') dir,current_setting('listen_addresses') tcp",
);
assert.equal(version.dir, folder + "/data");
assert.equal(version.tcp, host);
console.log("PostgreSQL", version.version, "loopback with SCRAM");
const ownerKey = randomBytes(32).toString("hex");
await query("create role ma_owner login password '" + ownerKey + "'");
const appKey = randomBytes(32).toString("hex");
await query("create role ma_runtime login password '" + appKey + "'");
await query("create database clinic_test owner ma_owner");
await query("alter role ma_runtime set statement_timeout='10s'");
await bootstrap.end();
const uri = (user, secret = ownerKey) =>
  "postgresql://" + user + ":" + secret + "@127.0.0.1:" + port + "/clinic_test";
process.env.DATABASE_URL = uri("ma_owner");
process.env.DOCUMENT_INDEX_KEY = randomBytes(32).toString("hex");
process.argv.push("--migrate");
const { database } = await import("../dist/db.js");
import https from "node:https";
import http from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createHash, createHmac, generateKeyPairSync, sign } from "node:crypto";
const owner = await database(false);
process.argv.pop();
await owner(async (q) => {
  await q(readFileSync("demo.sql", "utf8"));
  await q("grant usage on schema public to ma_runtime");
  await q("grant select on all tables in schema public to ma_runtime");
  await q("grant usage on all sequences in schema public to ma_runtime");
  await q("grant insert on audit,sessions to ma_runtime");
  await q("grant update,delete on sessions to ma_runtime");
  await q("grant update(active) on accounts,employees to ma_runtime");
});
const tls = {
  cert: readFileSync(folder + "/cert"),
  key: readFileSync(folder + "/key"),
};
async function listen(s) {
  s.listen(0, host);
  await once(s, "listening");
  return s.address().port;
}
const reserve = http.createServer();
const internal = await listen(reserve);
reserve.close();
const gateway = https.createServer(tls, (req, res) => {
  const dest = http.request(
    {
      host,
      port: internal,
      path: req.url,
      method: req.method,
      headers: req.headers,
    },
    (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    },
  );
  dest.on("error", () => {
    res.writeHead(502);
    res.end();
  });
  req.pipe(dest);
});
const origin = "https://localhost:" + (await listen(gateway));
const client = "clinic",
  secret = randomBytes(30).toString("hex");
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
const json = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
const codes = new Map();
const codeFor = (params, variant) => {
  const code = randomBytes(24).toString("hex");
  codes.set(code, { params, variant });
  return (
    origin +
    "/callback?" +
    new URLSearchParams({ code, state: params.get("state") })
  );
};
const pwd = randomBytes(18).toString("hex"),
  seed = randomBytes(20);
function otp() {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac("sha1", seed).update(buf).digest();
  return String(
    (mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1000000,
  ).padStart(6, "0");
}
let used = "";
const fixture = https.createServer(tls, async (req, res) => {
  const url = new URL(req.url, issuer);
  const reply = (value, status = 200) => {
    res.writeHead(status, {
      "content-type": "application/json",
      "cache-control": "no-store",
    });
    res.end(JSON.stringify(value));
  };
  if (url.pathname === "/.well-known/openid-configuration")
    return reply({
      issuer,
      authorization_endpoint: issuer + "/authorize",
      token_endpoint: issuer + "/token",
      jwks_uri: issuer + "/keys",
      response_types_supported: ["code"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["RS256"],
      code_challenge_methods_supported: ["S256"],
    });
  if (url.pathname === "/keys")
    return reply({
      keys: [
        {
          ...publicKey.export({ format: "jwk" }),
          alg: "RS256",
          use: "sig",
          kid: "local",
        },
      ],
    });
  let body = "";
  for await (const chunk of req) body += chunk;
  const p = new URLSearchParams(body);
  if (url.pathname === "/authorize") {
    const s = url.searchParams;
    if (
      s.get("redirect_uri") !== origin + "/callback" ||
      s.get("client_id") !== client
    )
      return reply({}, 400);
    if (req.method === "GET") {
      res.setHeader("content-type", "text/html");
      res.end(
        '<form method="post"><label>Test password<input type="password" name="pwd"></label><label>Test OTP<input name="otp"></label><button>Verify</button></form>',
      );
      return;
    }
    if (p.get("pwd") !== pwd || p.get("otp") !== otp() || used === p.get("otp"))
      return reply({}, 403);
    used = p.get("otp");
    res.writeHead(303, { location: codeFor(s, "valid") });
    res.end();
    return;
  }
  if (url.pathname !== "/token") return reply({}, 404);
  const record = codes.get(p.get("code"));
  codes.delete(p.get("code"));
  const { params, variant } = record || {};
  if (
    !params ||
    p.get("client_id") !== client ||
    p.get("client_secret") !== secret ||
    p.get("redirect_uri") !== origin + "/callback" ||
    createHash("sha256")
      .update(p.get("code_verifier") || "")
      .digest("base64url") !== params.get("code_challenge")
  )
    return reply({ error: "invalid_grant" }, 400);
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: issuer,
    aud: client,
    sub: "demo-reception",
    nonce: params.get("nonce"),
    acr: "2",
    amr: ["pwd", "otp"],
    auth_time: now,
    iat: now,
    exp: now + 300,
  };
  Object.assign(
    claims,
    {
      weak: { acr: "1" },
      single: { amr: ["pwd"] },
      old: { auth_time: now - 900 },
      nonce: { nonce: "mismatch" },
      expired: { exp: now - 120 },
      unknown: { sub: "unassigned" },
      audience: { aud: "other" },
      manager: { sub: "demo-manager" },
    }[variant],
  );
  const input = json({ alg: "RS256", kid: "local" }) + "." + json(claims);
  const signature = sign(
    "RSA-SHA256",
    Buffer.from(input),
    variant === "signature" ? other.privateKey : privateKey,
  );
  reply({
    access_token: randomBytes(16).toString("hex"),
    token_type: "Bearer",
    id_token: input + "." + signature.toString("base64url"),
  });
});
const issuer = "https://127.0.0.1:" + (await listen(fixture));
const app = spawn(process.execPath, ["dist/server.js"], {
  env: {
    ...process.env,
    NODE_ENV: "staging",
    ORIGIN: origin,
    ISSUER: issuer,
    CLIENT_ID: client,
    CLIENT_SECRET: secret,
    PORT: String(internal),
    DATABASE_URL: uri("ma_runtime", appKey),
  },
  stdio: ["ignore", "pipe", "inherit"],
});
const request = (url, cookie = "", headers = {}, body) =>
  fetch(url, {
    redirect: "manual",
    headers: { cookie, ...headers },
    method: body ? "POST" : "GET",
    body,
  });
const boardUrl = origin + "/api/board";
const pair = (r) => r.headers.get("set-cookie")?.split(";")[0];
async function login(variant = "valid", existing = "") {
  const first = await request(origin + "/login", existing);
  assert.equal(first.status, 302);
  const params = new URL(first.headers.get("location")).searchParams;
  assert.equal(params.get("code_challenge_method"), "S256");
  assert.equal(params.get("prompt"), "login");
  const location = new URL(codeFor(params, variant));
  if (variant === "state") location.searchParams.set("state", "bad");
  const cookie = [existing, pair(first)].filter(Boolean).join("; ");
  const result = await request(location, cookie);
  if (!["valid", "manager"].includes(variant)) {
    assert.equal(result.status, 403, variant);
    return;
  }
  assert.equal(result.status, 302);
  assert.equal((await request(location, cookie)).status, 403);
  const header = result.headers
    .getSetCookie()
    .find((x) => x.startsWith("__Host-ma="));
  for (const k of ["Secure", "HttpOnly", "SameSite=Lax", "Path=/"])
    assert.ok(header.includes(k));
  return header.split(";")[0];
}
try {
  await Promise.race([
    once(app.stdout, "data"),
    once(app, "exit").then(() => {
      throw Error("startup");
    }),
  ]);
  assert.equal((await request(boardUrl)).status, 401);
  for (const v of [
    "weak",
    "single",
    "old",
    "expired",
    "audience",
    "nonce",
    "signature",
    "state",
    "unknown",
  ])
    await login(v);
  assert.equal((await owner((q) => q("select * from sessions"))).length, 0);
  console.log("Rejected nine invalid identity cases");
  const first = await login(),
    next = await login("valid", first);
  assert.notEqual(first, next);
  assert.equal((await request(boardUrl, first)).status, 401);
  const board = await (await request(boardUrl, next)).json();
  assert.equal(board.name, "Lina");
  const headers = {
    origin,
    "content-type": "application/json",
    "x-csrf": board.csrf,
  };
  assert.equal(
    (await request(origin + "/api/finance/list", next, headers, "{}")).status,
    403,
  );
  assert.equal(
    (await request(origin + "/api/touch", next, { origin }, "{}")).status,
    403,
  );
  assert.equal(
    (
      await request(
        origin + "/api/touch",
        next,
        { ...headers, origin: issuer },
        "{}",
      )
    ).status,
    403,
  );
  assert.equal(
    (await request(origin + "/api/touch", next, headers, "{}")).status,
    200,
  );
  await owner((q) =>
    q("update sessions set touched=now()-interval '16 minutes'"),
  );
  assert.equal((await request(boardUrl, next)).status, 401);
  const manager = await login("manager");
  assert.equal((await request(boardUrl, manager)).status, 200);
  await owner((q) =>
    q("update sessions set expires=now()-interval '1 second'"),
  );
  assert.equal((await request(boardUrl, manager)).status, 401);
  const logout = await login();
  const csrf = (await (await request(boardUrl, logout)).json()).csrf;
  assert.equal(
    (
      await request(
        origin + "/api/logout",
        logout,
        { ...headers, "x-csrf": csrf },
        "{}",
      )
    ).status,
    200,
  );
  assert.equal((await request(boardUrl, logout)).status, 401);
  console.log(
    "Rotation, callback reuse, permissions, CSRF, idle and absolute expiry and logout passed",
  );
  await owner((q) =>
    q("update accounts set active=false where subject='demo-reception'"),
  );
  await login("disabled");
  await owner((q) =>
    q("update accounts set active=true where subject='demo-reception'"),
  );
  console.log("Disabled account denied");
  const browser = spawn("python", ["tests/auth_browser.py"], {
    env: {
      ...process.env,
      TEST_APP: origin,
      TEST_PWD: pwd,
      TEST_SEED: seed.toString("hex"),
    },
    stdio: "inherit",
  });
  assert.equal((await once(browser, "exit"))[0], 0);
} finally {
  app.kill();
  fixture.close();
  gateway.close();
}
