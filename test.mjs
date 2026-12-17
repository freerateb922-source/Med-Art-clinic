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
    "approval separation, bilingual PDF, patient binding, immutable versions and signed scan",
    async () => {
      const director = await login("director"),
        review = await login("reviewer");
      const auth = new Map([
        [c, b],
        [m, admin],
        [director, await board(director)],
        [review, await board(review)],
      ]);
      assert.deepEqual(auth.get(director).patients, []);
      const post = async (role, path, data, expected = 200) => {
        const res = await request(
          "/api/consent/" + path,
          role,
          data,
          auth.get(role).csrf,
        );
        assert.equal(res.status, expected, path);
        return res.json();
      };
      const content = {
        en: "Consultation · Training sample",
        ar: "استشارة تجريبية",
        textEn:
          "This sample demonstrates bilingual printing and handwritten signature spaces. It contains no approved medical or legal terms.",
        textAr:
          "هذا نموذج تجريبي لاختبار الطباعة باللغتين ومساحات التوقيع اليدوي. لا يتضمن أي نص طبي أو قانوني معتمد.",
        fields: [{ en: "Reference", ar: "المرجع", required: true }],
      };
      const draft = { content, services: [1] };
      await post(c, "draft", draft, 403);
      const { id: version } = await post(m, "draft", draft);
      await post(m, "activate", { version }, 409);
      await post(m, "medical", { version }, 403);
      await post(director, "medical", { version });
      await post(review, "review", { version });
      await post(m, "activate", { version });
      const { visits } = await post(c, "record", { patient: 1 });
      const req = {
        visit: visits[0].visit,
        patient: 1,
        version,
        values: ["QA-06"],
      };
      await post(c, "issue", { ...req, patient: 2 }, 400);
      await post(c, "issue", { ...req, values: [""] }, 400);
      if (!process.env.CHROMIUM && !process.env.RUN_PDF_TESTS) {
        return;
      }
      const issued = await post(c, "issue", req);
      const form = { ...issued, patient: 1 };
      await post(c, "issue", req, 409);
      const pdf = await post(c, "pdf", form);
      assert.equal(
        Buffer.from(pdf.bytes, "base64").subarray(0, 5).toString(),
        "%PDF-",
      );
      if (process.env.SAMPLE_OUT)
        (await import("node:fs")).writeFileSync(
          process.env.SAMPLE_OUT,
          Buffer.from(pdf.bytes, "base64"),
        );
      await post(c, "pdf", { ...form, patient: 2 }, 404);
      const row = (await post(m, "list", {})).versions[0];
      await post(m, "draft", {
        ...draft,
        content: { ...content, en: "Updated title" },
        template: row.template,
        base: 1,
      });
      await post(m, "retire", { version });
      assert.equal((await post(c, "pdf", form)).bytes, pdf.bytes);
      await post(c, "upload", { ...form, bytes: "QkFE" }, 400);
      const scan = (await import("node:fs"))
        .readFileSync("public/logo.png")
        .toString("base64");
      await post(c, "upload", { ...form, bytes: scan });
      await post(c, "upload", { ...form, bytes: scan }, 409);
      await post(c, "signed", form, 403);
      assert.equal((await post(m, "signed", form)).bytes, scan);
    },
  );
  await t.test(
    "catalog, exact price, eligibility, leave, archive, stale writes",
    async () => {
      const list = async () =>
        (await request("/api/catalog/list", m, {}, admin.csrf)).json();
      const save = async (data) =>
        request(
          "/api/catalog/save",
          m,
          { revision: (await list()).revision, ...data },
          admin.csrf,
        );
      assert.equal(
        (await request("/api/catalog/list", c, {}, b.csrf)).status,
        403,
      );
      assert.equal(
        (await request("/api/catalog/save", c, {}, b.csrf)).status,
        403,
      );
      const group = {
        kind: "specialties",
        name: "Test specialty",
        arabic: "اختبار",
        active: true,
      };
      const specialty = (await (await save(group)).json()).id;
      assert.ok(specialty);
      assert.equal((await save({ ...group, revision: 0 })).status, 409);
      const dr = {
        kind: "doctors",
        name: "Test Doctor",
        arabic: "طبيب",
        specialty,
        active: true,
        links: [1],
      };
      const doctor = (await (await save(dr)).json()).id;
      assert.ok(doctor);
      assert.equal(
        (await save({ ...group, id: specialty, active: false })).status,
        409,
      );
      const svc = {
        kind: "services",
        name: "Demo Service",
        arabic: "خدمة",
        price: "250.07",
        duration: 45,
        category: 1,
        specialty,
        active: true,
        links: [doctor],
      };
      const service = (await (await save(svc)).json()).id;
      assert.ok(service);
      assert.equal(
        (await save({ ...svc, id: service, price: "1.001" })).status,
        409,
      );
      assert.equal(
        (await save({ ...svc, id: service, price: "325.8" })).status,
        200,
      );
      const x = await list();
      assert.equal(x.services.find((r) => r.id === service).fils, "32580");
      assert.deepEqual(
        x.history.filter((r) => r.service === service).map((r) => r.fils),
        ["32580", "25007"],
      );
      assert.ok(
        x.eligible.find((r) => r.service === service && r.doctor === doctor),
      );
      const leave = {
        kind: "leave",
        id: doctor,
        from: b.today,
        to: new Date(Date.parse(b.today) + 86400000).toISOString().slice(0, 10),
        restore: false,
      };
      assert.equal((await save(leave)).status, 200);
      assert.equal(
        (await list()).leave.filter((x) => x.doctor === doctor).length,
        2,
      );
      assert.equal((await save({ ...leave, restore: true })).status, 200);
      assert.equal(
        (await list()).leave.filter((x) => x.doctor === doctor).length,
        0,
      );
      assert.equal((await save({ ...leave, id: 1 })).status, 409);
      assert.equal((await save({ ...dr, id: 1, active: false })).status, 409);
      assert.equal(
        (await save({ ...dr, id: doctor, active: false })).status,
        200,
      );
      assert.equal(
        (await list()).doctors.find((x) => x.id === doctor).active,
        false,
      );
    },
  );
  await t.test(
    "Dubai booking, concurrent conflict, override, reschedule, leave and follow-up",
    async () => {
      const post = (op, data, manager = false) =>
        request(
          "/api/schedule/" + op,
          manager ? m : c,
          data,
          manager ? admin.csrf : b.csrf,
        );
      const day = new Date(Date.parse(b.today) + 2 * 86400000)
        .toISOString()
        .slice(0, 10);
      const base = {
        day,
        doctor: 1,
        patient: 1,
        service: 1,
        start: 600,
        minutes: 45,
        followup: true,
      };
      const list = async () =>
        (await (await post("list", { day, days: 1 })).json()).rows;
      assert.equal((await post("save", { ...base, start: 500 })).status, 409);
      const attempts = await Promise.all([
        post("save", base),
        post("save", { ...base, patient: 2 }),
      ]);
      assert.deepEqual(attempts.map((x) => x.status).sort(), [200, 409]);
      const [first] = await list();
      assert.equal(first.time, "10:00");
      assert.equal(first.followup, true);
      const target = { id: first.id, revision: first.revision };
      assert.equal(
        (await post("status", { ...target, status: "absent" })).status,
        409,
      );
      assert.equal(
        (await post("save", { ...base, patient: first.patient, doctor: 2 }))
          .status,
        409,
      );
      const other = { ...base, patient: 3, reason: "Synthetic override" };
      assert.equal((await post("save", other)).status, 403);
      assert.equal((await post("save", other, true)).status, 200);
      assert.equal(
        (await post("status", { ...target, status: "confirmed" })).status,
        200,
      );
      const moved = { ...base, ...target, patient: first.patient, start: 645 };
      assert.equal((await post("save", moved)).status, 409);
      assert.equal((await post("save", { ...moved, revision: 1 })).status, 200);
      assert.equal((await list()).find((x) => x.id === first.id).time, "10:45");
      const history = await (await post("history", target)).json();
      assert.equal(history[0].event, "moved");
      assert.equal(history.length, 3);
      assert.equal(
        (await post("status", { ...target, revision: 2, status: "cancelled" }))
          .status,
        200,
      );
      const off = { day, doctor: 1, kind: "off" };
      assert.equal((await post("hours", off, true)).status, 409);
      assert.equal((await post("hours", { ...off, doctor: 2 })).status, 403);
      assert.equal(
        (await post("hours", { ...off, doctor: 2 }, true)).status,
        200,
      );
      assert.equal((await post("save", { ...base, doctor: 2 })).status, 409);
      assert.equal(
        (await post("hours", { ...off, doctor: 2, kind: "restore" }, true))
          .status,
        200,
      );
      assert.equal(
        (
          await post(
            "hours",
            { ...off, doctor: 2, kind: "weekly", start: 660, end: 960 },
            true,
          )
        ).status,
        200,
      );
      assert.equal((await post("save", { ...base, doctor: 2 })).status, 409);
      assert.equal(
        (await post("save", { ...base, doctor: 2, start: 660 })).status,
        200,
      );
    },
  );
  await t.test("procedure tracking permissions and overview", async () => {
    const arrived = b.appointments.find((x) => x.status === "arrived");
    const data = { id: arrived.id, revision: 0, status: "progress" };
    assert.equal(
      (await request("/api/schedule/status", c, data, b.csrf)).status,
      403,
    );
    assert.equal(
      (await request("/api/schedule/status", m, data, admin.csrf)).status,
      200,
    );
    assert.equal(
      (
        await request(
          "/api/schedule/status",
          m,
          { ...data, status: "completed", revision: 1 },
          admin.csrf,
        )
      ).status,
      200,
    );
    assert.ok(
      (await board(c)).procedures.some(
        (x) => x.appointment === arrived.id && x.status === "completed",
      ),
    );
  });
  await t.test(
    "registration, concurrent duplicates, private fields, search and configurable requirements",
    async () => {
      const post = (op, data, manager = false) =>
        request(
          "/api/patients/" + op,
          manager ? m : c,
          data,
          manager ? admin.csrf : b.csrf,
        );
      const fields = {
        first: "Demo",
        last: "Example",
        dob: "1994-02-08",
        mobile: "050 123 4567",
        document: "XY-123456",
        history: "test-only",
        arabic: "تجربة",
      };
      const results = await Promise.all(
        [1, 2].map(async () => {
          const r = await post("register", { fields });
          assert.equal(r.status, 200);
          return r.json();
        }),
      );
      const id = results.find((x) => x.id).id;
      assert.equal(results.find((x) => x.blocked).matches[0].id, id);
      const p = await (await post("profile", { id })).json();
      assert.equal(p.patient.mobile, "+971501234567");
      assert.equal(p.patient.reported, undefined);
      assert.equal(p.patient.document, undefined);
      assert.equal((await post("identity", fields)).status, 403);
      assert.equal(
        (await (await post("identity", { document: "xy123456" }, true)).json())
          .id,
        id,
      );
      const second = {
        ...fields,
        first: "Other",
        document: "",
        mobile: "+971 50 1234567",
      };
      const shared = await (await post("register", { fields: second })).json();
      assert.equal(shared.matches[0].id, id);
      assert.equal(shared.blocked, false);
      assert.ok(
        (
          await (
            await post("register", { fields: second, review: String(id) })
          ).json()
        ).id > id,
      );
      assert.equal(
        (await post("rules", { required: ["city"], revision: 0 })).status,
        403,
      );
      assert.equal(
        (await post("rules", { required: ["city"], revision: 0 }, true)).status,
        200,
      );
      assert.equal((await post("register", { fields })).status, 400);
      assert.equal(
        (await post("rules", { required: [], revision: 1 }, true)).status,
        200,
      );
    },
  );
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
    assert.equal(
      (await request("/api/checkin", c, { id, revision: 0 })).status,
      403,
    ),
  );
  await t.test("only one concurrent arrival succeeds", async () => {
    const r = await Promise.all([
      request("/api/checkin", c, { id, revision: 0 }, b.csrf),
      request("/api/checkin", m, { id, revision: 0 }, admin.csrf),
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
test("two appointments retain patient and visit snapshots across catalog changes", async () => {
  const { database, createVisit } = await import("./dist/db.js");
  const { patients } = await import("./dist/patients.js");
  process.argv.push("--test-db");
  const run = await database(true);
  await run(async (q) => {
    const [old] = await q("select * from visits where appointment=1");
    await q(
      "insert into appointments(patient,doctor,service,starts,minutes,status) select patient,doctor,service,starts-interval '30 days',minutes,'completed' from appointments where id=1",
    );
    await q(
      "insert into visits(appointment,doctor_name,service_name,price_fils) select max(id),'Past doctor','Past service',13500 from appointments",
    );
    await q("update services set price_fils=200,name='Revised'");
    const [booking] = await q(
      "select id,booked_fils from appointments where status='booked' order by id limit 1",
    );
    await createVisit(q, booking);
    const [snapshot] = await q(
      "select price_fils from visits where appointment=$1",
      [booking.id],
    );
    assert.notEqual(String(snapshot.price_fils), "200");
    assert.equal(snapshot.price_fils, booking.booked_fils);
    await q("update doctors set active=false,name='Retired'");
    const [status, result] = await patients(
      q,
      { id: 1, rights: ["patient.view", "finance.view"] },
      "POST /patients/profile",
      { id: 1 },
      async () => {},
    );
    assert.equal(status, 200);
    assert.equal(result.visits.length, 2);
    const [recent, past] = result.visits;
    assert.ok(recent.stamp > past.stamp);
    assert.equal(recent.fils, String(old.price_fils));
    assert.equal(recent.service, old.service_name);
    assert.equal(recent.doctor, old.doctor_name);
    assert.equal(past.fils, "13500");
    assert.equal(result.patient.id, 1);
  });
});
