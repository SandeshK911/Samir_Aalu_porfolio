// Converts the source artwork in source-images/ to WebP for the site (public/).
// Run with: npm run images
import sharp from "sharp";
import { mkdir, readdir, stat } from "node:fs/promises";
import { join } from "node:path";

const jobs = [
  // the full illustration: shown before the rig loads, and the iris source for the eyes
  { from: "source-images/samir-anime.png", to: "public/samir-anime.webp", quality: 88 },
];
for (const f of await readdir("source-images/anime")) {
  if (f.endsWith(".png")) {
    jobs.push({ from: join("source-images/anime", f), to: join("public/anime", f.replace(/\.png$/, ".webp")), quality: 90 });
  }
}

await mkdir("public/anime", { recursive: true });
let before = 0, after = 0;
for (const j of jobs) {
  await sharp(j.from).webp({ quality: j.quality, alphaQuality: 95, effort: 6, smartSubsample: true }).toFile(j.to);
  const a = (await stat(j.from)).size, b = (await stat(j.to)).size;
  before += a; after += b;
  console.log(`${j.to.padEnd(32)} ${(a / 1024).toFixed(0).padStart(5)} KB -> ${(b / 1024).toFixed(0).padStart(4)} KB`);
}
console.log(`total ${(before / 1024).toFixed(0)} KB -> ${(after / 1024).toFixed(0)} KB`);
