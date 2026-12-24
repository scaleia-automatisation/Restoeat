import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { convertirEnWebp } from "./convertir-image";
import { PHOTO_HEIC } from "./photo-heic.fixture";

const image = () =>
  sharp({ create: { width: 1200, height: 600, channels: 3, background: "#f5200a" } });

describe("convertirEnWebp", () => {
  it.each(["jpeg", "png", "webp", "avif", "gif", "tiff"] as const)(
    "convertit une image %s en WebP réduit",
    async (format) => {
      const webp = await convertirEnWebp(await image().toFormat(format).toBuffer(), 800);
      expect(await sharp(webp).metadata()).toMatchObject({
        format: "webp",
        width: 800,
        height: 400,
      });
    },
  );

  it("lit une photo HEIC d'iPhone", async () => {
    const webp = await convertirEnWebp(Buffer.from(PHOTO_HEIC, "base64"), 800);
    expect((await sharp(webp).metadata()).format).toBe("webp");
  });

  it("redresse la photo et garde la transparence d'un logo", async () => {
    const couchee = await image().jpeg().withMetadata({ orientation: 6 }).toBuffer();
    expect(await sharp(await convertirEnWebp(couchee, 800)).metadata()).toMatchObject({
      width: 400,
      height: 800,
    });
    const logo = await image().ensureAlpha(0.5).png().toBuffer();
    expect((await sharp(await convertirEnWebp(logo, 800)).metadata()).hasAlpha).toBe(true);
  });

  it("refuse un fichier qui n'est pas une image", async () => {
    await expect(convertirEnWebp(Buffer.from("<html></html>"), 800)).rejects.toThrow();
    await expect(convertirEnWebp(Buffer.from("0000ftypheic0000"), 800)).rejects.toThrow();
  });
});
