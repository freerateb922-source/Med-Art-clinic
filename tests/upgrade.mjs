import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  mkdtempSync,
  mkdirSync,
  copyFileSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { database } from "../dist/db.js";
import { recover, unpack } from "../dist/recovery.js";
test("009 → 010 preflight, isolated restore, wrong key, corruption and overwrite denial", async () => {
  const root = process.cwd(),
    work = mkdtempSync(join(tmpdir(), "ma-upgrade-")),
    repo = join(work, "app");
  mkdirSync(repo);
  mkdirSync(join(repo, "migrations"));
  for (const file of readdirSync(root).filter((x) => /^demo.*\.sql$/.test(x)))
    copyFileSync(file, join(repo, file));
  for (const file of readdirSync("migrations").filter((x) => x <= "009.sql"))
    copyFileSync("migrations/" + file, join(repo, "migrations", file));
  process.chdir(repo);
  process.env.BACKUP_DIR = join(work, "private");
  process.env.BACKUP_KEY = randomBytes(32).toString("hex");
  process.env.CONSENT_KEY = randomBytes(32).toString("hex");
  try {
    let db;
    const run = await database(true, (x) => (db = x));
    const [patient] = await run((q) =>
      q(
        "insert into patients(name,mobile) values('Upgrade fixture','+971000000000') returning id",
      ),
    );
    await db.close();
    copyFileSync(join(root, "migrations/010.sql"), "migrations/010.sql");
    const next = await database(true, (x) => (db = x));
    assert.equal((await next((q) => q("select * from migrations"))).length, 10);
    assert.equal(
      (
        await next((q) =>
          q("select name from patients where id=$1", [patient.id]),
        )
      )[0].name,
      "Upgrade fixture",
    );
    await db.close();
    const dir = process.env.BACKUP_DIR,
      file = join(dir, readdirSync(dir)[0]),
      raw = readFileSync(file);
    assert.equal(raw.includes("Upgrade fixture"), false);
    const key = process.env.BACKUP_KEY;
    process.env.BACKUP_KEY = randomBytes(32).toString("hex");
    assert.throws(() => unpack(raw));
    process.env.BACKUP_KEY = key;
    raw[51] ^= 1;
    assert.throws(() => unpack(raw));
    await assert.rejects(recover(file, repo), /EEXIST/);
    const dest = join(work, "restore");
    assert.equal((await recover(file, dest)).patients, 17);
    const copy = new PGlite(dest);
    assert.equal(
      (await copy.query("select name from migrations")).rows.length,
      9,
    );
    assert.equal(
      (await copy.query("select name from patients where id=$1", [patient.id]))
        .rows[0].name,
      "Upgrade fixture",
    );
    await copy.close();
  } finally {
    process.chdir(root);
    rmSync(work, { recursive: true, force: true });
  }
});
