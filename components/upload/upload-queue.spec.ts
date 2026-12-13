import { describe, expect, it, vi } from "vitest";
import type { MediaCompleteRequest, MediaPresignRequest } from "@/types/contract";
import { HeicConversionError } from "@/lib/client/heic";
import type { PosterResult } from "@/lib/client/poster";
import { GIB } from "./file-rules";
import { MAX_CONCURRENT_UPLOADS, POSTER_PRESIGN_KIND, UploadQueue, type UploadDeps } from "./upload-queue";
import { UploadHttpError, type PutArgs } from "./xhr";

const T0 = Date.parse("2026-04-26T12:00:00Z");
const photo = (name = "a.jpg") => new File([new Uint8Array(64)], name, { type: "image/jpeg" });
const video = (name = "v.mp4") => new File([new Uint8Array(64)], name, { type: "video/mp4" });

interface Harness {
  deps: UploadDeps;
  clock: { now: number };
  presigns: MediaPresignRequest[];
  completes: MediaCompleteRequest[];
  puts: PutArgs[];
}
function harness(overrides: Partial<UploadDeps> = {}): Harness {
  const clock = { now: T0 };
  const presigns: MediaPresignRequest[] = [];
  const completes: MediaCompleteRequest[] = [];
  const puts: PutArgs[] = [];
  let n = 0;
  const deps: UploadDeps = {
    presign: async (req) => {
      presigns.push(req);
      n++;
      const id = `a${String(n).padStart(7, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;
      return {
        media_id: id, key: `uploads/${id}/${req.target}`, upload_url: `https://r2.example/${id}`, upload_method: "PUT",
        upload_headers: { "Content-Type": req.mime }, expires_at: new Date(T0 + 15 * 60_000).toISOString().replace(/\.\d+Z$/, "Z"),
      };
    },
    complete: async (req) => {
      completes.push(req);
      return { media: { id: req.media_id } } as never;
    },
    put: async (args) => { puts.push(args); args.onProgress?.(1); },
    extractPoster: async (): Promise<PosterResult> => ({
      status: "ready", blob: new Blob([new Uint8Array(50_000)], { type: "image/jpeg" }), width: 720, height: 405,
      videoWidth: 1920, videoHeight: 1080, durationMs: 42000,
    }),
    convertHeic: async (f) => new File([new Uint8Array(32)], f.name.replace(/\.heic$/i, ".jpg"), { type: "image/jpeg" }),
    readImageSize: async () => ({ width: 4032, height: 3024 }),
    now: () => clock.now,
    ...overrides,
  };
  return { deps, clock, presigns, completes, puts };
}
const view = (q: UploadQueue, i = 0) => q.getSnapshot()[i];

describe("concurrency", () => {
  it("never runs more than three uploads at once, and starts the next as slots free up", async () => {
    const h = harness();
    let active = 0;
    let maxActive = 0;
    const gates: (() => void)[] = [];
    h.deps.put = async () => {
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise<void>((resolve) => gates.push(resolve));
      active--;
    };
    const q = new UploadQueue(h.deps);
    q.add(Array.from({ length: 8 }, (_, i) => photo(`p${i}.jpg`)));
    await vi.waitFor(() => expect(gates).toHaveLength(MAX_CONCURRENT_UPLOADS));
    expect(MAX_CONCURRENT_UPLOADS).toBe(3);
    expect(q.getSnapshot().filter((i) => i.status === "queued")).toHaveLength(5);

    gates.shift()?.(); // finish one -> exactly one more starts
    await vi.waitFor(() => expect(gates).toHaveLength(3));
    while (q.getSnapshot().some((i) => i.status !== "done")) {
      gates.shift()?.();
      await new Promise((r) => setTimeout(r, 0));
    }
    await q.idle();
    expect(maxActive).toBe(3);
    expect(q.getSnapshot().every((i) => i.status === "done")).toBe(true);
    expect(h.completes).toHaveLength(8);
  });
});

describe("rejections", () => {
  it("keeps a .zip and a 3 GB video visible as rejected, with no network calls and no retry", async () => {
    const h = harness();
    const q = new UploadQueue(h.deps);
    const big = video("huge.mp4");
    Object.defineProperty(big, "size", { value: 3 * GIB });
    q.add([new File([new Uint8Array(8)], "photos.zip", { type: "application/zip" }), big]);
    await q.idle();
    const [zip, huge] = q.getSnapshot();
    expect(zip).toMatchObject({ status: "rejected", retryable: false });
    expect(zip.error).toContain("supported format");
    expect(huge).toMatchObject({ status: "rejected", retryable: false });
    expect(huge.error).toContain("2 GiB");
    expect(h.presigns).toHaveLength(0);
    q.retry(zip.id);
    expect(view(q).status).toBe("rejected");
  });
});

describe("retry", () => {
  it("retrying a failed /complete never creates a second media row (same media_id, one presign, one PUT)", async () => {
    const h = harness();
    const complete = vi.fn(h.deps.complete).mockRejectedValueOnce(new Error("socket hang up"));
    h.deps.complete = complete;
    const q = new UploadQueue(h.deps);
    q.add([photo()]);
    await q.idle();
    expect(view(q)).toMatchObject({ status: "error", retryable: true });
    expect(view(q).error).not.toContain("socket"); // raw errors are never shown
    q.retry(view(q).id);
    await q.idle();
    expect(view(q).status).toBe("done");
    expect(h.presigns).toHaveLength(1);
    expect(h.puts).toHaveLength(1);
    expect(complete).toHaveBeenCalledTimes(2);
    expect(complete.mock.calls[0][0].media_id).toBe(complete.mock.calls[1][0].media_id);
  });

  it("retrying a failed PUT reuses the unexpired presign (same media_id) and uploads again", async () => {
    const h = harness();
    const put = vi.fn(h.deps.put).mockRejectedValueOnce(new UploadHttpError(null));
    h.deps.put = put;
    const q = new UploadQueue(h.deps);
    q.add([photo()]);
    await q.idle();
    expect(view(q).status).toBe("error");
    expect(view(q).error).toContain("interrupted");
    q.retry(view(q).id);
    await q.idle();
    expect(view(q).status).toBe("done");
    expect(h.presigns).toHaveLength(1);
    expect(put).toHaveBeenCalledTimes(2);
    expect(h.completes).toHaveLength(1);
  });

  it("re-presigns an expired slot and completes only the new media_id", async () => {
    const h = harness();
    const put = vi.fn(h.deps.put).mockRejectedValueOnce(new UploadHttpError(403));
    h.deps.put = put;
    const q = new UploadQueue(h.deps);
    q.add([photo()]);
    await q.idle();
    h.clock.now = T0 + 20 * 60_000; // presign (15 min) has expired
    q.retry(view(q).id);
    await q.idle();
    expect(h.presigns).toHaveLength(2);
    expect(h.completes).toHaveLength(1);
    expect(h.completes[0].media_id).toContain("a0000002");
  });

  it("does not retry items that are not failed", async () => {
    const h = harness();
    const q = new UploadQueue(h.deps);
    q.add([photo()]);
    await q.idle();
    q.retry(view(q).id);
    await q.idle();
    expect(h.completes).toHaveLength(1);
  });
});

describe("what gets sent", () => {
  it("sends event_id, caption, dimensions and exact upload headers", async () => {
    const h = harness();
    const q = new UploadQueue(h.deps, { eventId: "evt-9" });
    q.add([photo("team.jpg")]);
    q.setCaption(view(q).id, "  Before the demo  ");
    await q.idle();
    expect(h.presigns[0]).toMatchObject({ filename: "team.jpg", mime: "image/jpeg", kind: "photo", target: "original", event_id: "evt-9" });
    expect(h.puts[0].headers).toEqual({ "Content-Type": "image/jpeg" });
    expect(h.completes[0]).toMatchObject({ kind: "photo", event_id: "evt-9", caption: "Before the demo", width: 4032, height: 3024 });
  });

  it("sends no poster_key for photos and documents", async () => {
    const h = harness();
    const q = new UploadQueue(h.deps);
    q.add([photo(), new File([new Uint8Array(8)], "notes.pdf", { type: "application/pdf" })]);
    await q.idle();
    expect(h.completes).toHaveLength(2);
    for (const c of h.completes) expect(c).not.toHaveProperty("poster_key");
  });

  it("converts HEIC to JPEG before presigning, and presigns the JPEG", async () => {
    const h = harness();
    const convertHeic = vi.fn(h.deps.convertHeic);
    h.deps.convertHeic = convertHeic;
    const q = new UploadQueue(h.deps);
    q.add([new File([new Uint8Array(64)], "IMG_7.heic", { type: "image/heic" })]);
    await q.idle();
    expect(convertHeic).toHaveBeenCalledTimes(1);
    expect(h.presigns[0]).toMatchObject({ filename: "IMG_7.jpg", mime: "image/jpeg", kind: "photo" });
    expect(view(q).status).toBe("done");
  });

  it("shows a visible, retry-able error when HEIC conversion fails, without presigning", async () => {
    const h = harness({ convertHeic: async () => { throw new HeicConversionError(); } });
    const q = new UploadQueue(h.deps);
    q.add([new File([new Uint8Array(64)], "IMG_8.heic", { type: "image/heic" })]);
    await q.idle();
    expect(view(q)).toMatchObject({ status: "error", retryable: true });
    expect(h.presigns).toHaveLength(0);
  });

  it("uploads a video poster with target=poster and completes with poster_key", async () => {
    const h = harness();
    const q = new UploadQueue(h.deps);
    q.add([video()]);
    await q.idle();
    expect(h.presigns.map((p) => p.target)).toEqual(["poster", "original"]);
    expect(h.presigns[0]).toMatchObject({ kind: POSTER_PRESIGN_KIND, mime: "image/jpeg" });
    expect(POSTER_PRESIGN_KIND).toBe("video"); // unconfirmed against the contract; see upload-queue.ts
    expect(h.completes[0].poster_key).toMatch(/poster$/);
    expect(h.completes[0]).toMatchObject({ width: 1920, height: 1080, duration_ms: 42000 });
    expect(view(q).posterState).toBe("ready");
  });

  it("continues without a poster when extraction falls back, and flags the fallback", async () => {
    const h = harness({ extractPoster: async () => ({ status: "fallback", reason: "timeout" }) });
    const q = new UploadQueue(h.deps);
    q.add([video()]);
    await q.idle();
    expect(view(q)).toMatchObject({ status: "done", posterState: "fallback" });
    expect(h.presigns.map((p) => p.target)).toEqual(["original"]);
    expect(h.completes[0]).toHaveProperty("poster_key", null);
  });
});
