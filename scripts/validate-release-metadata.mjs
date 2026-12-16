import { readFile } from "node:fs/promises";

const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const release = JSON.parse(await readFile(new URL("../app-version.json", import.meta.url), "utf8"));
const app = await readFile(new URL("../app.js", import.meta.url), "utf8");

if (pkg.version !== release.version) {
  throw new Error(`package.json version ${pkg.version} does not match app-version.json version ${release.version}`);
}
if (!app.includes(`const APP_VERSION = "${pkg.version}";`)) {
  throw new Error("APP_VERSION in app.js is out of sync with package.json.");
}
if (!release.apkUrl?.endsWith("/android-latest/Nava-AI.apk")) {
  throw new Error("The release APK URL must point to the stable android-latest asset.");
}
console.log(`Release metadata is consistent for Nava AI v${pkg.version}.`);
