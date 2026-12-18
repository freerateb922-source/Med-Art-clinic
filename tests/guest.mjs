import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import assert from "node:assert/strict";
import { request } from "node:http";
import { randomBytes } from "node:crypto";
const hosted = process.argv.includes("--render");
const secret = randomBytes(24).toString("hex");
const publicURL = "https://trial-check.onrender.com";
const server = spawn(
  process.execPath,
  [
    "dist/server.js",
    "--demo",
    "--test-db",
    hosted ? "--render-trial" : "--guest-trial",
  ],
  {
    env: {
      PATH: process.env.PATH,
      PORT: "4175",
      ...(hosted
        ? {
            RENDER: "true",
            RENDER_EXTERNAL_URL: publicURL,
            NODE_ENV: "trial",
            GUEST_PASSWORD: secret,
          }
        : {}),
      CODESPACES: "true",
      CODESPACE_NAME: "guest-check",
    },
    stdio: ["ignore", "pipe", "inherit"],
  },
);
try {
  const lines = createInterface({ input: server.stdout })[
    Symbol.asyncIterator
  ]();
  const origin = (await lines.next()).value;
  assert.equal(
    origin,
    hosted ? publicURL : "https://guest-check-4175.app.github.dev",
  );
  const message = (await lines.next()).value;
  if (hosted) assert.equal(message, "Synthetic trial ready");
  const password = hosted ? secret : message.split(": ")[1];
  const send = (path, data, cookie = "", site = "same-origin") =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          host: "127.0.0.1",
          port: 4175,
          path,
          method: data ? "POST" : "GET",
          headers: {
            host: hosted ? new URL(publicURL).host : "localhost:4175",
            origin: hosted
              ? site === "same-origin"
                ? publicURL
                : "http://localhost:4175"
              : "http://localhost:4175",
            cookie,
            "content-type": "application/json",
            "x-refresh": "0",
            "sec-fetch-site": site,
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
      req.end(data ? JSON.stringify(data) : undefined);
    });
  const manager = { role: "manager", password };
  assert.equal(JSON.parse((await send("/config")).body).guest, true);
  assert.equal((await send("/login", manager, "", "cross-site")).status, 403);
  assert.equal((await send("/login", { role: "staff", password })).status, 403);
  assert.equal(
    (await send("/login", { role: "manager", password: "invalid" })).status,
    401,
  );
  assert.equal((await send("/api/board")).status, 401);
  const login = await send("/login", manager);
  assert.equal(login.status, 200);
  const cookie = login.cookies[0];
  for (const flag of ["__Host-ma=", "Secure", "HttpOnly", "SameSite=Lax"])
    assert.ok(cookie.includes(flag));
  const board = await send("/api/board", null, cookie.split(";")[0]);
  assert.equal(board.status, 200);
  assert.ok(JSON.parse(board.body).rights.includes("users.manage"));
  console.log("Guest manager session, permissions and rejection tests passed");
} finally {
  server.kill();
}
