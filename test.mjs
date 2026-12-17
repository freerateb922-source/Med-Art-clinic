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
      env: {
        ...process.env,
        BACKUP_DIR: "",
        BACKUP_KEY: "",
        PORT: "4276",
        DEMO_PASSWORD: password,
      },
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
    "billing access, exact fils, concurrency, refunds, discounts and methods",
    async () => {
      const account = await login("accountant"),
        ab = await board(account);
      assert.equal(ab.financeOnly, true);
      const post = (k, data = {}, user = m) =>
        request(
          "/api/finance/" + k,
          user,
          data,
          user === m ? admin.csrf : user === account ? ab.csrf : b.csrf,
        );
      assert.equal((await post("list", {}, c)).status, 403);
      const list = async () => await (await post("list")).json();
      const row = (await list()).rows.find((x) => x.patient === 1);
      const key = { visit: row.visit, patient: 1 },
        bill = { ...key, agreed: "250.05", discount: "0.06" };
      assert.equal(
        (await post("invoice", { ...bill, discount: "251" })).status,
        400,
      );
      assert.equal((await post("invoice", bill, c)).status, 403);
      const invoice = (await (await post("invoice", bill, account)).json()).id;
      assert.ok(invoice);
      assert.equal((await post("invoice", bill)).status, 409);
      const pay = { ...key, invoice, method: 1, amount: "100.01", revision: 0 };
      assert.equal(
        (await post("deposit", { ...pay, amount: "1.001" })).status,
        400,
      );
      const result = await Promise.all([
        post("deposit", pay),
        post("deposit", pay, account),
      ]);
      assert.deepEqual(result.map((x) => x.status).sort(), [200, 409]);
      const original = (await result.find((x) => x.ok).json()).id;
      assert.equal(
        (await post("payment", { ...pay, revision: 1, amount: "149.99" }))
          .status,
        400,
      );
      assert.equal(
        (await post("payment", { ...pay, revision: 1, amount: "149.98" }))
          .status,
        200,
      );
      const refund = { ...pay, revision: 2, original, amount: "0.02" };
      assert.equal((await post("refund", refund, account)).status, 403);
      assert.equal((await post("refund", refund)).status, 200);
      assert.equal(
        (await post("refund", { ...refund, revision: 3, amount: "100" }))
          .status,
        400,
      );
      assert.equal(
        (await post("method", { id: 2, active: false })).status,
        200,
      );
      assert.equal(
        (
          await post("payment", {
            ...pay,
            method: 2,
            revision: 3,
            amount: "0.02",
          })
        ).status,
        400,
      );
      assert.equal((await post("method", { id: 2, active: true })).status, 200);
      assert.deepEqual(
        (await list()).entries.map((x) => Number(x.amount)),
        [2, 14998, 10001],
      );
    },
  );
  await t.test(
    "report permissions, Dubai filters and XLSX reconciliation",
    async () => {
      const acct = await login("accountant"),
        ab = await board(acct);
      const post = (p, d = {}, user = m) =>
        request(
          "/api/reports/" + p,
          user,
          d,
          user === m ? admin.csrf : user === acct ? ab.csrf : b.csrf,
        );
      const filter = { from: admin.today, to: admin.today, report: "all" };
      assert.equal((await post("preview", filter, c)).status, 403);
      assert.equal((await post("export", filter, c)).status, 403);
      assert.equal((await post("export", filter, acct)).status, 403);
      assert.equal(
        (await post("preview", { ...filter, report: "patients" }, acct)).status,
        403,
      );
      assert.equal(
        (await post("preview", { ...filter, from: "2026-02-30" })).status,
        400,
      );
      assert.equal(
        (
          await post("export", {
            ...filter,
            report: "patients",
            columns: ["dob"],
          })
        ).status,
        400,
      );
      const preview = async (params = {}) => {
        const r = await post("preview", { ...filter, ...params });
        assert.equal(r.status, 200);
        return r.json();
      };
      const sheets = await preview();
      const s = sheets[0].rows[0];
      assert.deepEqual(
        [s.count, s.billed, s.received, s.refunded, s.net, s.outstanding],
        [14, 24999, 24999, 2, 24997, 2],
      );
      assert.equal(
        (await preview({ report: "payments", method: 2 }))[0].rows.length,
        0,
      );
      assert.equal(
        (await preview({ report: "appointments", status: "absent" }))[0].rows
          .length,
        1,
      );
      assert.equal(
        (await preview({ report: "balances", state: "Partial" }))[0].rows
          .length,
        1,
      );
      assert.equal(
        (await preview({ report: "appointments", doctor: 1, service: 1 }))[0]
          .rows.length,
        5,
      );
      const Excel = (await import("exceljs")).default;
      const load = async (params = {}) => {
        const res = await post("export", { ...filter, ...params });
        assert.equal(res.status, 200);
        const wb = new Excel.Workbook();
        await wb.xlsx.load(Buffer.from((await res.json()).bytes, "base64"));
        return wb;
      };
      const wb = await load();
      assert.equal(wb.worksheets.length, sheets.length);
      const ws = wb.getWorksheet("Payments");
      assert.equal(ws.views[0].ySplit, 5);
      assert.ok(ws.autoFilter);
      assert.equal(ws.getCell("A5").fill.fgColor.argb, "FF145C43");
      assert.equal(ws.getCell("I6").value instanceof Date, true);
      assert.equal(ws.getCell("L6").value, 100.01);
      assert.equal(ws.getCell("N9").result, 249.97);
      assert.ok(ws.getCell("N9").formula.startsWith("SUBTOTAL"));
      const patient = (
        await load({ report: "patients", columns: ["patient", "name"] })
      ).worksheets[0];
      assert.deepEqual(patient.getRow(5).values.slice(1), [
        "Patient ID",
        "Patient",
      ]);
    },
  );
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
  await t.test(
    "backup controls restricted and disabled when unconfigured",
    async () => {
      for (const action of ["status", "run"]) {
        assert.equal(
          (await request("/api/backup/" + action, c, {}, b.csrf)).status,
          403,
        );
      }
      const result = await request("/api/backup/status", m, {}, admin.csrf);
      assert.equal((await result.json()).enabled, false);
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
  await t.test(
    "staff permissions, conflicting saves, session invalidation and immutable employee identity",
    async () => {
      const post = (k, data = {}, cookie = m, csrf = admin.csrf) =>
        request("/api/staff/" + k, cookie, data, csrf);
      const list = async () => await (await post("list")).json();
      assert.equal((await post("list", {}, c, b.csrf)).status, 403);
      let { revision } = await list();
      const role = {
        name: "Front office",
        rights: ["daily.view", "patient.view"],
        create: true,
      };
      assert.equal(
        (await post("role", { ...role, revision, rights: ["roles.manage"] }))
          .status,
        403,
      );
      assert.equal(
        (
          await post("role", {
            ...role,
            revision,
            name: "Super Administrator",
            create: false,
          })
        ).status,
        403,
      );
      assert.equal((await post("role", { ...role, revision })).status, 200);
      const emp = {
        name: "Synthetic clerk",
        job: "Reception",
        active: true,
        enabled: true,
        subject: "staff-desk",
        roles: [role.name],
      };
      assert.equal((await post("employee", { ...emp, revision })).status, 409);
      revision++;
      assert.equal(
        (await post("employee", { ...emp, revision, id: 1 })).status,
        403,
      );
      assert.equal(
        (
          await post("employee", {
            ...emp,
            revision,
            roles: ["Super Administrator"],
          })
        ).status,
        403,
      );
      const outcomes = await Promise.all([
        post("employee", { ...emp, revision }),
        post("employee", { ...emp, revision }),
      ]);
      assert.deepEqual(outcomes.map((x) => x.status).sort(), [200, 409]);
      const { id } = await outcomes.find((x) => x.ok).json();
      revision++;
      assert.equal((await post("employee", { ...emp, revision })).status, 409);
      const sign = async () =>
        request("/login", "", {
          role: "staff",
          password,
          subject: emp.subject,
        });
      const staffLogin = async () => {
        const r = await sign();
        assert.equal(r.status, 200);
        return r.headers.get("set-cookie").split(";")[0];
      };
      const one = await staffLogin();
      assert.deepEqual((await board(one)).rights.sort(), role.rights);
      assert.equal(
        (
          await post("role", {
            ...role,
            revision,
            create: false,
            rights: [...role.rights, "checkin"],
          })
        ).status,
        200,
      );
      revision++;
      assert.equal((await request("/api/board", one)).status, 401);
      const two = await staffLogin();
      assert.ok((await board(two)).rights.includes("checkin"));
      assert.equal((await post("revoke", { id, revision })).status, 200);
      revision++;
      assert.equal((await request("/api/board", two)).status, 401);
      const three = await staffLogin();
      const edit = { ...emp, subject: "", id };
      assert.equal(
        (await post("employee", { ...edit, revision, active: false })).status,
        200,
      );
      revision++;
      assert.equal((await request("/api/board", three)).status, 401);
      assert.equal((await sign()).status, 403);
      assert.equal(
        (await post("employee", { ...edit, revision, enabled: false })).status,
        200,
      );
      revision++;
      assert.equal((await sign()).status, 403);
      assert.equal((await post("employee", { ...edit, revision })).status, 200);
      const saved = await list();
      assert.equal(saved.history.length, 7);
      assert.equal(saved.employees.find((x) => x.id === id).active, true);
      assert.equal((await request("/api/board", three)).status, 401);
    },
  );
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
    const { finance } = await import("./dist/finance.js");
    const [code] = await finance(
      q,
      { id: 1, rights: ["finance.view", "finance.invoice"] },
      "invoice",
      { visit: old.id, patient: 1, agreed: "250.00", discount: "12.35" },
      async () => {},
    );
    assert.equal(code, 200);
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
    const [inv] = await q("select * from invoices where visit=$1", [old.id]);
    assert.equal(String(inv.agreed), "25000");
    assert.equal(String(inv.discount), "1235");
    assert.equal(inv.service, old.service_name);
    assert.equal(inv.doctor, old.doctor_name);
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

test("operational report isolation, stable IDs, safe Excel text and append-only export history", async () => {
  const { database } = await import("./dist/db.js");
  const { reports } = await import("./dist/reports.js");
  const Excel = (await import("exceljs")).default;
  if (!process.argv.includes("--test-db")) process.argv.push("--test-db");
  const run = await database(true);
  await run(async (q) => {
    const [clock] = await q(
      "select to_char(now() at time zone 'Asia/Dubai','YYYY-MM-DD') today",
    );
    const f = {
      from: clock.today,
      to: clock.today,
      report: "visits",
      patient: 1,
    };
    const runReport = (path, params) =>
      reports(
        q,
        { id: 1, rights: ["report.export", "patient.view", "report.view"] },
        path,
        params,
        async () => {},
      );
    const [code, list] = await runReport("preview", f);
    assert.equal(code, 200);
    assert.equal(list[0].rows.length, 1);
    assert.equal(list[0].rows[0].patient, "MA-P-000001");
    assert.equal(
      (await runReport("export", { ...f, report: "payments" }))[0],
      403,
    );
    const [, ops] = await runReport("preview", {
      ...f,
      patient: 0,
      report: "all",
    });
    assert.equal(
      ops.some(
        (s) =>
          s.columns.includes("bookedValue") ||
          s.columns.includes("mobile") ||
          s.columns.includes("net"),
      ),
      false,
    );
    await q("update patients set name='=1+1' where id=1");
    const [, result] = await runReport("export", f);
    const wb = new Excel.Workbook();
    await wb.xlsx.load(Buffer.from(result.bytes, "base64"));
    const cell = wb.worksheets[0].getCell("D6");
    assert.equal(cell.value, "'=1+1");
    assert.equal(cell.formula, undefined);
    const [audit] = await q("select actor,filters,report from export_logs");
    assert.deepEqual(
      [audit.actor, audit.report, audit.filters.patient],
      [1, "visits", 1],
    );
    assert.equal(
      (await q("select name from patients where id=1"))[0].name,
      "=1+1",
    );
  });
  await assert.rejects(
    run((q) => q("delete from export_logs")),
    /immutable export log/,
  );
});

test("delegation boundaries and preserved cashier history after deactivation", async () => {
  const { database } = await import("./dist/db.js");
  const { staff } = await import("./dist/staff.js");
  const { finance } = await import("./dist/finance.js");
  if (!process.argv.includes("--test-db")) process.argv.push("--test-db");
  const run = await database(true);
  await run(async (q) => {
    const [cashier] = await q(
      "select id,employee from accounts where subject='demo-accountant'",
    );
    const actor = {
      id: cashier.id,
      rights: ["finance.view", "finance.invoice", "finance.collect"],
    };
    const noop = async () => {};
    const [visit] = await q("select id from visits where appointment=1");
    const key = { visit: visit.id, patient: 1 };
    const [code, bill] = await finance(
      q,
      actor,
      "invoice",
      { ...key, agreed: "31.00", discount: "0" },
      noop,
    );
    assert.equal(code, 200);
    const [ok, tx] = await finance(
      q,
      actor,
      "payment",
      { ...key, invoice: bill.id, revision: 0, amount: "31.00", method: 1 },
      noop,
    );
    assert.equal(ok, 200);
    const edit = {
      revision: 0,
      id: cashier.employee,
      name: "Demo Accountant",
      job: "Cashier",
      active: false,
      enabled: true,
      roles: ["Accountant"],
    };
    const limited = { id: 2, rights: ["users.manage"] };
    assert.equal((await staff(q, limited, "employee", edit, noop))[0], 403);
    assert.equal(
      (
        await staff(
          q,
          limited,
          "role",
          {
            revision: 0,
            name: "Escalation",
            create: true,
            rights: ["medical.view"],
          },
          noop,
        )
      )[0],
      403,
    );
    const owner = { id: 1, rights: ["users.manage", "roles.manage"] };
    assert.equal((await staff(q, owner, "employee", edit, noop))[0], 200);
    assert.equal(
      (await q("select * from effective_permissions where id=$1", [cashier.id]))
        .length,
      0,
    );
    const [record] = await q(
      "select t.actor as cashier,i.actor as issuer,t.amount::text from transactions t join invoices i on t.invoice=i.id where t.id=$1",
      [tx.id],
    );
    assert.deepEqual(record, {
      cashier: cashier.id,
      issuer: cashier.id,
      amount: "3100",
    });
    const [created, member] = await staff(
      q,
      owner,
      "employee",
      {
        name: "Synthetic employee",
        job: "Office",
        active: true,
        roles: [],
        enabled: false,
        revision: 1,
      },
      noop,
    );
    assert.equal(created, 200);
    assert.equal(
      (await q("select id from accounts where employee=$1", [member.id]))
        .length,
      0,
    );
  });
  await assert.rejects(
    run((q) => q("delete from access_history")),
    /immutable access event/,
  );
});
