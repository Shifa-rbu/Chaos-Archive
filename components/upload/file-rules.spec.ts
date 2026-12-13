import { describe, expect, it } from "vitest";
import { GIB, MIB, SIZE_LIMITS, classifyFile } from "./file-rules";

describe("classifyFile", () => {
  it("rejects a 3 GB video (limit is 2 GiB)", () => {
    const result = classifyFile({ name: "finale.mp4", type: "video/mp4", size: 3 * GIB });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("too_large");
      expect(result.message).toContain("2 GiB");
    }
  });

  it("rejects a .zip", () => {
    for (const type of ["application/zip", "application/x-zip-compressed", ""]) {
      const result = classifyFile({ name: "photos.zip", type, size: 5 * MIB });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toBe("unsupported_type");
    }
  });

  it("enforces each documented limit exactly", () => {
    expect(SIZE_LIMITS).toEqual({ photo: 25 * MIB, video: 2 * GIB, document: 50 * MIB });
    expect(classifyFile({ name: "a.jpg", type: "image/jpeg", size: 25 * MIB }).ok).toBe(true);
    expect(classifyFile({ name: "a.jpg", type: "image/jpeg", size: 25 * MIB + 1 }).ok).toBe(false);
    expect(classifyFile({ name: "a.mp4", type: "video/mp4", size: 2 * GIB }).ok).toBe(true);
    expect(classifyFile({ name: "a.pdf", type: "application/pdf", size: 50 * MIB + 1 }).ok).toBe(false);
  });

  it("classifies by MIME and flags HEIC for conversion, using the extension only when the type is empty", () => {
    expect(classifyFile({ name: "a.png", type: "image/png", size: 10 })).toMatchObject({ ok: true, kind: "photo", needsHeicConversion: false });
    expect(classifyFile({ name: "clip.mov", type: "video/quicktime", size: 10 })).toMatchObject({ ok: true, kind: "video" });
    expect(classifyFile({ name: "IMG_1.HEIC", type: "", size: 10 })).toMatchObject({ ok: true, kind: "photo", needsHeicConversion: true });
    expect(classifyFile({ name: "IMG_2.heif", type: "image/heif", size: 10 })).toMatchObject({ ok: true, needsHeicConversion: true });
    // a lying extension does not override a real MIME type
    expect(classifyFile({ name: "photo.jpg", type: "application/zip", size: 10 }).ok).toBe(false);
  });

  it("does not allow GIF, even with a .gif extension and no MIME type", () => {
    for (const file of [{ name: "loop.gif", type: "image/gif", size: 10 }, { name: "loop.gif", type: "", size: 10 }]) {
      const result = classifyFile(file);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toBe("unsupported_type");
    }
  });

  it("allows exactly the required types", () => {
    const docx = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    const pptx = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    const ok = (name: string, type: string, kind: string) =>
      expect(classifyFile({ name, type, size: 10 })).toMatchObject({ ok: true, kind });
    ok("a.jpg", "image/jpeg", "photo");
    ok("a.png", "image/png", "photo");
    ok("a.webp", "image/webp", "photo");
    ok("a.heic", "image/heic", "photo");
    ok("a.heif", "image/heif", "photo");
    ok("a.mp4", "video/mp4", "video");
    ok("a.mov", "video/quicktime", "video");
    ok("a.webm", "video/webm", "video");
    ok("a.pdf", "application/pdf", "document");
    ok("a.docx", docx, "document");
    ok("a.pptx", pptx, "document");
    ok("deck.pptx", "", "document"); // empty MIME falls back to the extension
    for (const [name, type] of [["a.avi", "video/x-msvideo"], ["a.doc", "application/msword"], ["a.xlsx", "application/vnd.ms-excel"], ["a.svg", "image/svg+xml"]]) {
      expect(classifyFile({ name, type, size: 10 }).ok).toBe(false);
    }
  });

  it("applies the 50 MiB document limit to DOCX and PPTX", () => {
    const docx = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    expect(classifyFile({ name: "a.docx", type: docx, size: 50 * MIB }).ok).toBe(true);
    expect(classifyFile({ name: "a.docx", type: docx, size: 50 * MIB + 1 }).ok).toBe(false);
  });
});
