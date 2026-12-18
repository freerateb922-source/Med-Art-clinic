import { cpSync, copyFileSync } from "node:fs";
cpSync("public", "dist/www", { recursive: true });
for (const [font, script, lang] of [
  ["manrope", "latin", "en"],
  ["cairo", "arabic", "ar"],
]) {
  copyFileSync(
    `node_modules/@fontsource-variable/${font}/files/${font}-${script}-wght-normal.woff2`,
    `dist/www/${lang}.woff2`,
  );
}

copyFileSync("trial-origin.mjs", "dist/trial-origin.mjs");
