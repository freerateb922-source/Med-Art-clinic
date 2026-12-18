import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import assert from "node:assert/strict";
import { request } from "node:http";
const server = spawn(
  process.execPath,
  ["dist/server.js", "--demo", "--test-db", "--private-trial"],
  {
    env: {
      PATH: process.env.PATH,
      CODESPACES: "true",
      CODESPACE_NAME: "trial-check",
    },
    stdio: ["ignore", "pipe", "inherit"],
  },
);
let bridge;
try {
  const lines = createInterface({ input: server.stdout })[
    Symbol.asyncIterator
  ]();
  const origin = (await lines.next()).value;
  assert.equal(origin, "https://trial-check-4173.app.github.dev");
  const password = (await lines.next()).value.split(": ")[1];
  const send = (
    path,
    source = origin,
    cookie = "",
    port = 4173,
    site = "same-origin",
  ) =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          host: "127.0.0.1",
          port,
          path,
          method: path === "/login" ? "POST" : "GET",
          headers: {
            host: new URL(origin).host.replace("4173", String(port)),
            "sec-fetch-site": site,
            "x-refresh": "0",
            origin: source,
            cookie,
            "content-type": "application/json",
          },
        },
        (res) => {
          let body = "";
          res.on("data", (chunk) => (body += chunk));
          res.on("end", () =>
            resolve({
              status: res.statusCode,
              cookies: res.headers["set-cookie"],
              body,
            }),
          );
        },
      );
      req.on("error", reject);
      req.end(
        path === "/login"
          ? JSON.stringify({ role: "manager", password })
          : undefined,
      );
    });
  assert.equal((await send("/login", "https://other.example")).status, 403);
  assert.equal((await send("/api/board")).status, 401);
  const login = await send("/login");
  assert.equal(login.status, 200);
  const cookie = login.cookies[0];
  for (const flag of ["__Host-ma=", "Secure", "HttpOnly", "SameSite=Lax"])
    assert.ok(cookie.includes(flag));
  const board = await send("/api/board", origin, cookie.split(";")[0]);
  assert.equal(board.status, 200);
  assert.ok(JSON.parse(board.body).patients.length);
  assert.equal(
    (await send("/login", "http://localhost:4173", "", "4173", "cross-site"))
      .status,
    403,
  );
  assert.equal((await send("/login", "http://localhost:4173")).status, 200);
  bridge = spawn(process.execPath, ["trial-bridge.mjs"], {
    env: { CODESPACES: "true", CODESPACE_NAME: "trial-check" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise((resolve, reject) => {
    bridge.stdout.once("data", resolve);
    bridge.once("exit", () => reject(Error("bridge failed")));
  });
  const local = "http://localhost:4174";
  for (const site of ["same-site", "cross-site", "none"])
    assert.equal((await send("/login", local, "", 4174, site)).status, 403);
  assert.equal(
    (await send("/login", "https://other.example", "", 4174)).status,
    403,
  );
  const via = await send("/login", local, "", 4174);
  assert.equal(via.status, 200);
  const dashboard = await send(
    "/api/board",
    local,
    via.cookies[0].split(";")[0],
    4174,
  );
  assert.equal(dashboard.status, 200);
  assert.equal(JSON.parse(dashboard.body).name, JSON.parse(board.body).name);
  console.log(
    "Trial origin, access denial, secure cookie and synthetic board passed",
  );
} finally {
  bridge?.kill();
  server.kill();
}
