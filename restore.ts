import { recover } from "./recovery.js";
import { resolve } from "node:path";
const [, , file, destination] = process.argv;
if (
  !file ||
  !destination ||
  process.env.DATABASE_URL ||
  process.env.NODE_ENV === "production"
)
  throw Error("Supply a local demo archive and a new directory");
try {
  console.log(
    "Verified synthetic restore",
    await recover(file, resolve(destination)),
  );
} catch {
  console.error("Restore failed. Quarantine any incomplete output.");
  process.exitCode = 1;
}
