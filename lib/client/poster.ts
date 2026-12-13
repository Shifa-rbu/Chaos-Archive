/**
 * Video poster extraction (browser only; the environment is injectable for tests).
 *
 * Offscreen <video preload="metadata"> -> seek to ~10% of duration (min 1 s; 0 for clips shorter than 1 s)
 * -> draw to a canvas at most 720 px wide -> JPEG. Quality (then size) steps down until the poster is <= 120 KB.
 * Any failure, or no result within 3 s, resolves to a "fallback" result so the upload can continue without a poster.
 */

export const POSTER_MAX_WIDTH = 720;
export const POSTER_MAX_BYTES = 120 * 1024;
export const POSTER_TIMEOUT_MS = 3000;
const QUALITIES = [0.82, 0.7, 0.58, 0.46, 0.34];
const MAX_SHRINK_STEPS = 3;

export type PosterResult =
  | { status: "ready"; blob: Blob; width: number; height: number; videoWidth: number; videoHeight: number; durationMs: number | null }
  | { status: "fallback"; reason: "timeout" | "error" | "too_large" };

export interface PosterVideo {
  preload: string;
  muted: boolean;
  playsInline: boolean;
  src: string;
  currentTime: number;
  readonly duration: number;
  readonly videoWidth: number;
  readonly videoHeight: number;
  readonly readyState: number;
  load(): void;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}
export interface PosterCanvas {
  width: number;
  height: number;
  getContext(kind: "2d"): { drawImage(source: PosterVideo, dx: number, dy: number, dw: number, dh: number): void } | null;
  toBlob(type: string, quality: number): Promise<Blob | null>;
}
export interface PosterEnv {
  createVideo(): PosterVideo;
  createCanvas(width: number, height: number): PosterCanvas;
  createObjectURL(blob: Blob): string;
  revokeObjectURL(url: string): void;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export function browserPosterEnv(): PosterEnv {
  return {
    createVideo: () => document.createElement("video"),
    createCanvas: (width, height) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      return {
        get width() { return canvas.width; },
        set width(v: number) { canvas.width = v; },
        get height() { return canvas.height; },
        set height(v: number) { canvas.height = v; },
        getContext: () => {
          const ctx = canvas.getContext("2d");
          // PosterVideo is always an HTMLVideoElement in the browser environment.
          return ctx ? { drawImage: (source, dx, dy, dw, dh) => ctx.drawImage(source as unknown as HTMLVideoElement, dx, dy, dw, dh) } : null;
        },
        toBlob: (type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality)),
      };
    },
    createObjectURL: (blob) => URL.createObjectURL(blob),
    revokeObjectURL: (url) => URL.revokeObjectURL(url),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  };
}

/** About 10% in, at least 1 s; clips shorter than 1 s use the first frame. */
export function posterSeekTime(durationSeconds: number): number {
  if (!Number.isFinite(durationSeconds) || durationSeconds < 1) return 0;
  return Math.max(1, durationSeconds * 0.1);
}

async function encodePoster(video: PosterVideo, env: PosterEnv): Promise<PosterResult> {
  const videoWidth = video.videoWidth;
  const videoHeight = video.videoHeight;
  if (!videoWidth || !videoHeight) throw new Error("no video dimensions");
  const durationMs = Number.isFinite(video.duration) ? Math.round(video.duration * 1000) : null;
  let width = Math.min(videoWidth, POSTER_MAX_WIDTH);
  for (let step = 0; step <= MAX_SHRINK_STEPS; step++) {
    const height = Math.max(1, Math.round((videoHeight * width) / videoWidth));
    const canvas = env.createCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no 2d context");
    ctx.drawImage(video, 0, 0, width, height);
    for (const quality of QUALITIES) {
      const blob = await canvas.toBlob("image/jpeg", quality);
      if (blob && blob.size > 0 && blob.size <= POSTER_MAX_BYTES) {
        return { status: "ready", blob, width, height, videoWidth, videoHeight, durationMs };
      }
    }
    width = Math.max(1, Math.round(width / 1.5));
  }
  return { status: "fallback", reason: "too_large" };
}

export function extractVideoPoster(file: Blob, env: PosterEnv = browserPosterEnv()): Promise<PosterResult> {
  return new Promise<PosterResult>((resolve) => {
    let settled = false;
    let url: string | null = null;
    let video: PosterVideo | null = null;
    let timer: unknown = null;
    const listeners: [string, () => void][] = [];

    const finish = (result: PosterResult) => {
      if (settled) return;
      settled = true;
      if (timer !== null) env.clearTimeout(timer);
      if (video) {
        for (const [type, fn] of listeners) video.removeEventListener(type, fn);
        video.src = "";
      }
      if (url) env.revokeObjectURL(url);
      resolve(result);
    };
    const fail = (reason: "timeout" | "error") => finish({ status: "fallback", reason });
    const on = (type: string, fn: () => void) => {
      video?.addEventListener(type, fn);
      listeners.push([type, fn]);
    };
    const capture = () => {
      if (settled || !video) return;
      encodePoster(video, env).then(finish, () => fail("error"));
    };

    try {
      timer = env.setTimeout(() => fail("timeout"), POSTER_TIMEOUT_MS);
      video = env.createVideo();
      video.preload = "metadata";
      video.muted = true;
      video.playsInline = true;
      on("error", () => fail("error"));
      on("loadedmetadata", () => {
        if (!video) return;
        const target = posterSeekTime(video.duration);
        if (target === 0) {
          if (video.readyState >= 2) capture();
          else on("loadeddata", capture);
        } else {
          on("seeked", capture);
          video.currentTime = target;
        }
      });
      url = env.createObjectURL(file);
      video.src = url;
      video.load();
    } catch {
      fail("error");
    }
  });
}
