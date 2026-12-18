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
try {
  const lines = createInterface({ input: server.stdout })[
    Symbol.asyncIterator
  ]();
  const origin = (await lines.next()).value;
  assert.equal(origin, "https://trial-check-4173.app.github.dev");
  const password = (await lines.next()).value.split(": ")[1];
  const send = (path, source = origin, cookie = "") =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          host: "127.0.0.1",
          port: 4173,
          path,
          method: path === "/login" ? "POST" : "GET",
          headers: {
            host: new URL(origin).host,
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
  console.log(
    "Trial origin, access denial, secure cookie and synthetic board passed",
  );
} finally {
  server.kill();
}
