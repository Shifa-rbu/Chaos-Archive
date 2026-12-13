import { describe, expect, it, vi } from "vitest";
import { HEIC_UNAVAILABLE_MESSAGE, HeicConversionError, convertHeicToJpeg, isHeic } from "./heic";

const heic = () => new File([new Uint8Array(2048)], "IMG_0042.HEIC", { type: "image/heic" });

describe("HEIC conversion", () => {
  it("detects HEIC/HEIF by MIME, or by extension when the type is empty", () => {
    expect(isHeic({ name: "a.heic", type: "image/heic" })).toBe(true);
    expect(isHeic({ name: "a.HEIF", type: "" })).toBe(true);
    expect(isHeic({ name: "a.jpg", type: "image/jpeg" })).toBe(false);
    expect(isHeic({ name: "a.heic", type: "image/jpeg" })).toBe(false);
  });

  it("converts to a JPEG File with a .jpg name", async () => {
    const convert = vi.fn(async () => new Blob([new Uint8Array(900)], { type: "image/jpeg" }));
    const original = heic();
    const result = await convertHeicToJpeg(original, convert);
    expect(convert).toHaveBeenCalledWith(original);
    expect(result.type).toBe("image/jpeg");
    expect(result.name).toBe("IMG_0042.jpg");
    expect(result.size).toBe(900);
  });

  it("throws a user-safe HeicConversionError when the converter fails or returns nothing", async () => {
    await expect(convertHeicToJpeg(heic(), async () => { throw new Error("wasm exploded at 0xdeadbeef"); })).rejects.toBeInstanceOf(HeicConversionError);
    await expect(convertHeicToJpeg(heic(), async () => new Blob([]))).rejects.toBeInstanceOf(HeicConversionError);
    await expect(convertHeicToJpeg(heic(), async () => { throw new Error("wasm exploded"); })).rejects.toThrow(/couldn’t be converted/);
  });

  it("with no converter supplied (dependency not yet approved) fails visibly and never passes the file through", async () => {
    const err = await convertHeicToJpeg(heic()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HeicConversionError);
    expect((err as Error).message).toBe(HEIC_UNAVAILABLE_MESSAGE);
  });

  it("contains no @ts-ignore / @ts-expect-error", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(new URL("./heic.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/@ts-(ignore|expect-error)/);
  });
});
