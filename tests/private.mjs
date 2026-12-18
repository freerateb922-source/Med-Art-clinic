import { randomBytes, scryptSync } from "node:crypto";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { createInterface } from "node:readline";
const port = process.argv.includes("--default-port") ? "4173" : "4176";
const salt = randomBytes(16).toString("hex"),
  password = randomBytes(18).toString("hex");
const digest = scryptSync(password, salt, 32, {
  N: 32768,
  maxmem: 67108864,
}).toString("hex");
const server = spawn(
  process.execPath,
  ["dist/server.js", "--demo", "--test-db", "--private-trial"],
  {
    env: {
      PATH: process.env.PATH,
      CODESPACES: "true",
      CODESPACE_NAME: "private-test",
      PORT: port,
      TRIAL_VERIFIER: salt + ":" + digest,
    },
  },
);
try {
  const lines = createInterface({ input: server.stdout })[
    Symbol.asyncIterator
  ]();
  assert.equal(
    (await lines.next()).value,
    `https://private-test-${port}.app.github.dev`,
  );
  const url = `http://127.0.0.1:${port}`;
  const login = (pass) =>
    fetch(url + "/login", {
      method: "POST",
      headers: {
        origin: `http://localhost:${port}`,
        "sec-fetch-site": "same-origin",
        "x-refresh": "0",
        "content-type": "application/json",
      },
      body: JSON.stringify({ role: "manager", password: pass }),
    });
  assert.equal((await login("invalid")).status, 401);
  const r = await login(password);
  assert.equal(r.status, 200);
  const board = await fetch(url + "/api/board", {
    headers: {
      cookie: "other=value;" + r.headers.get("set-cookie").split(";")[0],
    },
  });
  assert.equal(board.status, 200);
  assert.ok((await board.json()).patients.length);
  console.log("Private login, cookie and board OK");
} finally {
  server.kill();
}
