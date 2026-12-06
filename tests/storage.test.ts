import { expect, it } from "vitest";
import sharp from "sharp";
import { validateImage } from "../lib/storage";
it("validates and re-encodes a real small JPEG", async () => {
  const input = await sharp({
    create: { width: 20, height: 10, channels: 3, background: "green" },
  })
    .jpeg()
    .toBuffer();
  const result = await validateImage(input);
  expect((await sharp(result).metadata()).format).toBe("jpeg");
});
it("rejects disguised files and unsupported formats", async () => {
  await expect(
    validateImage(Buffer.from("<script>bad</script>")),
  ).rejects.toThrow();
  const png = await sharp({
    create: { width: 5, height: 5, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  await expect(validateImage(png)).rejects.toThrow("JPEG");
});
it("rejects excess dimensions and upload sizes", async () => {
  const big = await sharp({
    create: { width: 1601, height: 1, channels: 3, background: "white" },
  })
    .jpeg()
    .toBuffer();
  await expect(validateImage(big)).rejects.toThrow("1600px");
  await expect(
    validateImage(new Uint8Array(2 * 1024 * 1024 + 1)),
  ).rejects.toThrow("2 MB");
});
