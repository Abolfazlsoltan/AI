import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const pkg = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
const gradlePath = resolve(root, "android/app/build.gradle");
let gradle = await readFile(gradlePath, "utf8");

const [major, minor, patch] = String(pkg.version).split(".").map((part) => Number.parseInt(part, 10));
if ([major, minor, patch].some((part) => !Number.isInteger(part) || part < 0)) {
  throw new Error("package.json must contain a numeric MAJOR.MINOR.PATCH version.");
}
const versionCode = major * 10000 + minor * 100 + patch;
if (!/versionCode\s+\d+/.test(gradle) || !/versionName\s+["'][^"']+["']/.test(gradle)) {
  throw new Error("Could not locate Android versionCode/versionName in app/build.gradle.");
}
gradle = gradle
  .replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
  .replace(/versionName\s+["'][^"']+["']/, `versionName "${pkg.version}"`);

if (!gradle.includes("navaPersonalDebugSigning")) {
  gradle = gradle.replace(
    /android\s*\{/,
    `android {
    signingConfigs {
        debug {
            def navaPersonalDebugSigning = rootProject.file("../.ci-signing/debug.keystore")
            if (navaPersonalDebugSigning.exists()) {
                storeFile navaPersonalDebugSigning
                storePassword "nava-debug-store"
                keyAlias "nava-debug"
                keyPassword "nava-debug-store"
            }
        }
    }`
  );

  if (/buildTypes\s*\{/.test(gradle)) {
    gradle = gradle.replace(/buildTypes\s*\{/, `buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }`);
  } else {
    const closing = gradle.lastIndexOf("}");
    if (closing < 0) throw new Error("Could not locate closing android block.");
    gradle = gradle.slice(0, closing) + `
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
    }
` + gradle.slice(closing);
  }
}

await writeFile(gradlePath, gradle, "utf8");
console.log(`Configured Nava AI Android version ${pkg.version} (versionCode ${versionCode}).`);
