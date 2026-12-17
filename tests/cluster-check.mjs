import {
  createHash,
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import pg from "pg";
const dir = process.env.MA_TEST_DIR;
assert.match(dir, /^\/tmp\/medart-pg\.[A-Za-z0-9]{8}$/);
const phase = process.argv[2];
assert.ok(["before", "copy", "after"].includes(phase));
if (phase === "copy") {
  // Only a freshly initialized, cleanly stopped synthetic cluster is eligible.
  const limits = { maxBuffer: 128 * 1024 * 1024 };
  const tar = execFileSync(
    "tar",
    ["-C", dir + "/data", "-czf", "-", "."],
    limits,
  );
  const key = randomBytes(32),
    iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const file = dir + "/cold.enc";
  writeFileSync(
    file,
    Buffer.concat([
      iv,
      cipher.update(tar),
      cipher.final(),
      cipher.getAuthTag(),
    ]),
    { flag: "wx", mode: 0o600 },
  );
  const blob = readFileSync(file);
  const restore = createDecipheriv("aes-256-gcm", key, blob.subarray(0, 12));
  restore.setAuthTag(blob.subarray(-16));
  const recovered = Buffer.concat([
    restore.update(blob.subarray(12, -16)),
    restore.final(),
  ]);
  assert.ok(recovered.equals(tar));
  mkdirSync(dir + "/restored", { mode: 0o700 });
  execFileSync("tar", ["-C", dir + "/restored", "-xzf", "-"], {
    ...limits,
    input: recovered,
  });
} else {
  const client = new pg.Client({
    host: "127.0.0.1",
    port: Number(process.env.MA_TEST_PORT),
    database: "clinic_test",
    user: "ma_test",
    password: readFileSync(dir + "/pw", "utf8").trim(),
  });
  await client.connect();
  const sql = async (s) => (await client.query(s)).rows;
  const [check] = await sql("select current_setting('data_directory') dir");
  assert.equal(check.dir, dir + (phase === "before" ? "/data" : "/restored"));
  const tables = await sql(
    "select tablename from pg_tables where schemaname='public' order by tablename",
  );
  const digest = createHash("sha256");
  for (const { tablename } of tables) {
    assert.match(tablename, /^[a-z_]+$/);
    const rows = await sql(
      'select to_jsonb(t)::text record from public."' +
        tablename +
        '" t order by 1',
    );
    digest.update(JSON.stringify([tablename, rows]));
  }
  const seq = await sql(
    "select sequencename,last_value from pg_sequences where schemaname='public' order by sequencename",
  );
  digest.update(JSON.stringify(seq));
  const result = digest.digest("hex");
  if (phase === "before")
    writeFileSync(dir + "/expected", result, { flag: "wx" });
  else {
    assert.equal(result, readFileSync(dir + "/expected", "utf8"));
    console.log(
      "Restored and matched",
      tables.length,
      "tables and",
      seq.length,
      "sequence values",
    );
  }
  await client.end();
}
