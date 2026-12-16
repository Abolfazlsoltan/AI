import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";

const root = process.cwd();
const androidRes = resolve(root, "android/app/src/main/res");
const svg = await readFile(resolve(root, "icons/icon.svg"));
const densities = [
  ["mipmap-mdpi", 48],
  ["mipmap-hdpi", 72],
  ["mipmap-xhdpi", 96],
  ["mipmap-xxhdpi", 144],
  ["mipmap-xxxhdpi", 192]
];

for (const [folder, size] of densities) {
  const dir = resolve(androidRes, folder);
  await mkdir(dir, { recursive: true });
  const png = await sharp(svg).resize(size, size).png().toBuffer();
  await writeFile(resolve(dir, "ic_launcher.png"), png);
  await writeFile(resolve(dir, "ic_launcher_round.png"), png);
}

const drawableDir = resolve(androidRes, "drawable-nodpi");
const adaptiveDir = resolve(androidRes, "mipmap-anydpi-v26");
const valuesDir = resolve(androidRes, "values");
await Promise.all([drawableDir, adaptiveDir, valuesDir].map((dir) => mkdir(dir, { recursive: true })));
await sharp(svg).resize(432, 432).png().toFile(resolve(drawableDir, "ic_launcher_foreground.png"));

const adaptiveIcon = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@drawable/ic_launcher_foreground"/>
</adaptive-icon>
`;
await writeFile(resolve(adaptiveDir, "ic_launcher.xml"), adaptiveIcon, "utf8");
await writeFile(resolve(adaptiveDir, "ic_launcher_round.xml"), adaptiveIcon, "utf8");
await writeFile(resolve(valuesDir, "ic_launcher_background.xml"), `<?xml version="1.0" encoding="utf-8"?>\n<resources><color name="ic_launcher_background">#171824</color></resources>\n`, "utf8");

console.log("Generated Nava AI launcher icons for Android densities and adaptive launchers.");
