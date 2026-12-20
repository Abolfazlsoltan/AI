import { cp, mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const webDir = resolve(root, "www");
const files = [
  "index.html",
  "app.js",
  "db.js",
  "cloud.js",
  "gemini.js",
  "styles.css",
  "manifest.webmanifest",
  "app-version.json",
  "sw.js"
];

await rm(webDir, { recursive: true, force: true });
await mkdir(webDir, { recursive: true });

for (const file of files) {
  await cp(resolve(root, file), resolve(webDir, file));
}

await cp(resolve(root, "icons"), resolve(webDir, "icons"), { recursive: true });

console.log(`Prepared ${files.length + 1} web assets in www/ for Capacitor.`);
