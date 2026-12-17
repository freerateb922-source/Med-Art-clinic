import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
test("local foundation API", async (t) => {
  const password = randomBytes(12).toString("hex");
  const server = spawn(
    process.execPath,
    ["dist/server.js", "--demo", "--test-db"],
    {
      env: { ...process.env, PORT: "4276", DEMO_PASSWORD: password },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  t.after(() => server.kill());
  await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("startup");
    }),
  ]);
  const origin = "http://127.0.0.1:4276";
  function request(path, cookie = "", body, csrf = "") {
    return fetch(origin + path, {
      headers: {
        origin,
        cookie,
        "content-type": "application/json",
        "x-csrf": csrf,
      },
      method: body ? "POST" : "GET",
      body: JSON.stringify(body),
    });
  }
  const login = async (role) =>
    (await request("/login", "", { password, role })).headers
      .get("set-cookie")
      .split(";")[0];
  const board = async (c) => (await request("/api/board", c)).json();
  await t.test("guest and wrong password denied", async () => {
    assert.equal((await request("/api/board")).status, 401);
    assert.equal(
      (await request("/login", "", { password: "invalid" })).status,
      401,
    );
  });
  const c = await login("reception"),
    m = await login("manager"),
    b = await board(c),
    admin = await board(m);
  await t.test(
    "settings access, validation, concurrency and audit",
    async () => {
      const route = "/api/settings";
      const data = {
        config: { ...admin.prefs.config, branchEn: "Test branch" },
        revision: 0,
      };
      assert.equal((await request(route, c, data, b.csrf)).status, 403);
      assert.equal((await request(route, m, data)).status, 403);
      assert.equal(
        (
          await request(
            route,
            m,
            { ...data, upload: "data:image/png;base64,AAAA" },
            admin.csrf,
          )
        ).status,
        400,
      );
      assert.equal(
        (
          await request(
            route,
            m,
            { ...data, config: { ...data.config, order: [] } },
            admin.csrf,
          )
        ).status,
        400,
      );
      assert.equal((await request(route, m, data, admin.csrf)).status, 200);
      assert.equal((await request(route, m, data, admin.csrf)).status, 409);
      const info = (await board(c)).prefs.config;
      assert.equal(info.branchEn, "Test branch");
      assert.equal(info.email, undefined);
      assert.ok(
        (await (await request("/api/audit", m)).json()).some(
          (x) => x.event === "settings #1",
        ),
      );
    },
  );
  await t.test("audit restricted", async () => {
    assert.equal((await request("/api/audit", c)).status, 403);
    assert.equal((await request("/api/audit", m)).status, 200);
  });
  const { id } = b.appointments.find((r) => r.status === "booked");
  await t.test("CSRF required", async () =>
    assert.equal((await request("/api/checkin", c, { id })).status, 403),
  );
  await t.test("only one concurrent arrival succeeds", async () => {
    const r = await Promise.all([
      request("/api/checkin", c, { id }, b.csrf),
      request("/api/checkin", m, { id }, admin.csrf),
    ]);
    assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]);
    assert.equal(
      (await board(m)).appointments.find((x) => x.id === id).status,
      "arrived",
    );
  });
  await t.test("logout revokes session", async () => {
    await request("/api/logout", c, {}, b.csrf);
    assert.equal((await request("/api/board", c)).status, 401);
  });
});
