import sharp from "sharp";
import { readFile, writeFile } from "node:fs/promises";
const svg = await readFile(new URL("../public/icon.svg", import.meta.url));
for (const size of [180, 192, 512]) {
  await sharp(svg)
    .resize(size, size)
    .flatten({ background: "#263e36" })
    .png()
    .toFile(new URL(`../public/icon-${size}.png`, import.meta.url).pathname);
}
