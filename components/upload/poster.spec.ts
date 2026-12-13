import { afterEach, describe, expect, it, vi } from "vitest";
import {
  POSTER_MAX_BYTES,
  POSTER_MAX_WIDTH,
  POSTER_TIMEOUT_MS,
  extractVideoPoster,
  posterSeekTime,
  type PosterCanvas,
  type PosterEnv,
  type PosterVideo,
} from "./poster";

class FakeVideo implements PosterVideo {
  preload = "";
  muted = false;
  playsInline = false;
  src = "";
  currentTime = 0;
  duration = 0;
  videoWidth = 0;
  videoHeight = 0;
  readyState = 0;
  private handlers = new Map<string, Set<() => void>>();
  load() {}
  addEventListener(type: string, fn: () => void) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type)?.add(fn);
  }
  removeEventListener(type: string, fn: () => void) {
    this.handlers.get(type)?.delete(fn);
  }
  emit(type: string) {
    [...(this.handlers.get(type) ?? [])].forEach((fn) => fn());
  }
  loadMetadata(duration: number, w = 1920, h = 1080) {
    this.duration = duration;
    this.videoWidth = w;
    this.videoHeight = h;
    this.emit("loadedmetadata");
  }
}

function makeEnv(sizeFactor = 0.7) {
  const video = new FakeVideo();
  const canvases: { width: number; height: number; qualities: number[] }[] = [];
  const revoked: string[] = [];
  const env: PosterEnv = {
    createVideo: () => video,
    createCanvas: (width, height): PosterCanvas => {
      const record = { width, height, qualities: [] as number[] };
      canvases.push(record);
      return {
        width,
        height,
        getContext: () => ({ drawImage: () => undefined }),
        // Fake JPEG size model: bigger canvas and higher quality => bigger file.
        toBlob: async (_type, quality) => {
          record.qualities.push(quality);
          return new Blob([new Uint8Array(Math.round(width * height * quality * sizeFactor))], { type: "image/jpeg" });
        },
      };
    },
    createObjectURL: () => "blob:fake-video",
    revokeObjectURL: (url) => void revoked.push(url),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  };
  return { env, video, canvases, revoked };
}

afterEach(() => vi.useRealTimers());

describe("posterSeekTime", () => {
  it("is 10% of duration, at least 1 s, and 0 for clips shorter than 1 s", () => {
    expect(posterSeekTime(100)).toBeCloseTo(10);
    expect(posterSeekTime(5)).toBe(1);
    expect(posterSeekTime(1)).toBe(1);
    expect(posterSeekTime(0.5)).toBe(0);
    expect(posterSeekTime(Number.NaN)).toBe(0);
  });
});

describe("extractVideoPoster", () => {
  it("makes a JPEG poster under 120 KB and at most 720 px wide, seeking to ~10%", async () => {
    const { env, video, canvases, revoked } = makeEnv();
    const pending = extractVideoPoster(new Blob(["v"]), env);
    expect(video.preload).toBe("metadata");
    video.loadMetadata(60);
    expect(video.currentTime).toBeCloseTo(6);
    video.emit("seeked");
    const result = await pending;
    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.blob.type).toBe("image/jpeg");
    expect(result.blob.size).toBeLessThanOrEqual(POSTER_MAX_BYTES);
    expect(result.blob.size).toBeLessThan(120 * 1024);
    expect(result.width).toBeLessThanOrEqual(POSTER_MAX_WIDTH);
    expect(result.width).toBe(720);
    expect(result.height).toBe(405);
    expect(result.durationMs).toBe(60000);
    // quality stepped down until it fit
    expect(canvases[0].qualities.length).toBeGreaterThan(1);
    expect(revoked).toEqual(["blob:fake-video"]);
  });

  it("shrinks the canvas when even the lowest quality is too big", async () => {
    const { env, video, canvases } = makeEnv(3);
    const pending = extractVideoPoster(new Blob(["v"]), env);
    video.loadMetadata(30, 1920, 1080);
    video.emit("seeked");
    const result = await pending;
    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(canvases.length).toBeGreaterThan(1);
    expect(result.width).toBeLessThan(720);
    expect(result.blob.size).toBeLessThanOrEqual(POSTER_MAX_BYTES);
  });

  it("falls back (too_large) if no size/quality combination fits", async () => {
    const { env, video } = makeEnv(1000);
    const pending = extractVideoPoster(new Blob(["v"]), env);
    video.loadMetadata(30, 1920, 1080);
    video.emit("seeked");
    expect(await pending).toEqual({ status: "fallback", reason: "too_large" });
  });

  it("uses the first frame (no seek) for clips shorter than 1 second", async () => {
    const { env, video } = makeEnv();
    const pending = extractVideoPoster(new Blob(["v"]), env);
    video.loadMetadata(0.5);
    expect(video.currentTime).toBe(0);
    video.readyState = 2;
    video.emit("loadeddata");
    expect((await pending).status).toBe("ready");
  });

  it("falls back after 3 seconds if the video never produces a frame", async () => {
    vi.useFakeTimers();
    const { env, revoked } = makeEnv();
    let outcome: unknown = null;
    const pending = extractVideoPoster(new Blob(["v"]), env).then((r) => (outcome = r));
    await vi.advanceTimersByTimeAsync(POSTER_TIMEOUT_MS - 1);
    expect(outcome).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(outcome).toEqual({ status: "fallback", reason: "timeout" });
    expect(revoked).toEqual(["blob:fake-video"]);
  });

  it("falls back immediately on a video error", async () => {
    const { env, video } = makeEnv();
    const pending = extractVideoPoster(new Blob(["v"]), env);
    video.emit("error");
    expect(await pending).toEqual({ status: "fallback", reason: "error" });
  });

  it("ignores late events after a timeout", async () => {
    vi.useFakeTimers();
    const { env, video, canvases } = makeEnv();
    const pending = extractVideoPoster(new Blob(["v"]), env);
    await vi.advanceTimersByTimeAsync(POSTER_TIMEOUT_MS);
    await pending;
    video.loadMetadata(60);
    video.emit("seeked");
    expect(canvases).toHaveLength(0);
  });
});
