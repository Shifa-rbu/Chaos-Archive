/**
 * Framework-free upload queue (works with React's useSyncExternalStore).
 *
 * Per file: [HEIC -> JPEG] -> [video poster] -> presign + PUT poster -> presign + PUT original -> complete.
 * - At most MAX_CONCURRENT_UPLOADS files are in flight.
 * - Failed files stay in the list. retry() resumes from the failed step and reuses the presigned slot (and so the
 *   same media_id) while it is unexpired, and never calls complete twice with different media_ids, so a retry
 *   cannot create a second media row. Rows are only created by /complete, which is idempotent per media_id.
 */
import { ApiError } from "@/lib/api/client";
import type { MediaCompleteRequest, MediaPresignRequest, MediaPresignResponse, MediaResponse } from "@/types/contract";
import { HeicConversionError } from "@/lib/client/heic";
import type { PosterResult } from "@/lib/client/poster";
import { UploadHttpError, type PutArgs } from "./xhr";
import { SIZE_LIMITS, classifyFile, formatBytes, type MediaKind } from "./file-rules";

export const MAX_CONCURRENT_UPLOADS = 3;
const PRESIGN_SAFETY_MS = 30_000;
/**
 * UNCONFIRMED against the API contract: the `kind` sent when presigning a video's poster (target: "poster").
 * The spec only says kind is photo | video | document. "video" (the poster belongs to a video) is my reading;
 * "photo" (the bytes are a JPEG) is the other plausible one. Confirm with Khudaija, then change only this constant.
 */
export const POSTER_PRESIGN_KIND: MediaKind = "video";
const GENERIC_ERROR = "Something went wrong with this upload. Please retry.";

export type UploadStatus = "queued" | "preparing" | "uploading" | "finalizing" | "done" | "error" | "rejected";
export type PosterState = "n/a" | "pending" | "ready" | "fallback";

export interface UploadItemView {
  id: string;
  name: string;
  kind: MediaKind | null;
  bytes: number;
  caption: string;
  status: UploadStatus;
  /** 0..1 for the original file's bytes. */
  progress: number;
  error: string | null;
  posterState: PosterState;
  /** Photo (converted if HEIC) or video poster, for the thumbnail. */
  previewBlob: Blob | null;
  retryable: boolean;
}

export interface UploadDeps {
  presign(request: MediaPresignRequest): Promise<MediaPresignResponse>;
  complete(request: MediaCompleteRequest): Promise<MediaResponse>;
  put(args: PutArgs): Promise<void>;
  extractPoster(file: Blob): Promise<PosterResult>;
  convertHeic(file: File): Promise<File>;
  readImageSize(file: Blob): Promise<{ width: number; height: number } | null>;
  now(): number;
}

interface Slot {
  mediaId: string;
  key: string;
  url: string;
  headers: Record<string, string>;
  expiresAt: number;
  uploaded: boolean;
}
interface Prepared {
  blob: Blob;
  filename: string;
  mime: string;
  width?: number;
  height?: number;
  durationMs?: number;
  poster: Extract<PosterResult, { status: "ready" }> | null;
}
interface Entry {
  view: UploadItemView;
  file: File;
  kind: MediaKind | null;
  needsHeic: boolean;
  mime: string;
  prepared?: Prepared;
  poster?: Slot;
  original?: Slot;
  completed: boolean;
}

function safeMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof UploadHttpError || error instanceof HeicConversionError) return error.message;
  if (error instanceof OversizeAfterConversion) return error.message;
  return GENERIC_ERROR;
}
class OversizeAfterConversion extends Error {
  constructor(bytes: number) {
    super(`The converted JPEG is ${formatBytes(bytes)}, over the ${formatBytes(SIZE_LIMITS.photo)} photo limit.`);
  }
}

export class UploadQueue {
  private entries: Entry[] = [];
  private snapshot: readonly UploadItemView[] = [];
  private listeners = new Set<() => void>();
  private runs = new Set<Promise<void>>();
  private running = 0;
  private counter = 0;

  constructor(private readonly deps: UploadDeps, private readonly options: { eventId?: string } = {}) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = (): readonly UploadItemView[] => this.snapshot;

  add(files: readonly File[]): void {
    for (const file of files) {
      const id = `upload-${++this.counter}`;
      const result = classifyFile(file);
      const base: UploadItemView = {
        id, name: file.name, kind: null, bytes: file.size, caption: "", status: "queued", progress: 0,
        error: null, posterState: "n/a", previewBlob: null, retryable: false,
      };
      if (!result.ok) {
        this.entries.push({ view: { ...base, status: "rejected", error: result.message }, file, kind: null, needsHeic: false, mime: "", completed: false });
      } else {
        this.entries.push({
          view: { ...base, kind: result.kind, posterState: result.kind === "video" ? "pending" : "n/a" },
          file, kind: result.kind, needsHeic: result.needsHeicConversion, mime: result.mime, completed: false,
        });
      }
    }
    this.emit();
    this.pump();
  }

  setCaption(id: string, caption: string): void {
    const entry = this.find(id);
    if (!entry || entry.view.status === "done" || entry.view.status === "rejected") return;
    entry.view = { ...entry.view, caption };
    this.emit();
  }

  retry(id: string): void {
    const entry = this.find(id);
    if (!entry || entry.view.status !== "error") return;
    this.patch(entry, { status: "queued", error: null, retryable: false });
    this.pump();
  }

  /** Removes an item that is not currently in flight (queued, failed, rejected or done). */
  remove(id: string): void {
    const entry = this.find(id);
    if (!entry || ["preparing", "uploading", "finalizing"].includes(entry.view.status)) return;
    this.entries = this.entries.filter((e) => e !== entry);
    this.emit();
  }

  /** Resolves when nothing is queued or running. */
  async idle(): Promise<void> {
    while (this.runs.size > 0) await Promise.allSettled([...this.runs]);
  }

  // ---- internals -------------------------------------------------------------------------------------------

  private find(id: string): Entry | undefined {
    return this.entries.find((e) => e.view.id === id);
  }
  private emit(): void {
    this.snapshot = this.entries.map((e) => e.view);
    this.listeners.forEach((l) => l());
  }
  private patch(entry: Entry, change: Partial<UploadItemView>): void {
    entry.view = { ...entry.view, ...change };
    this.emit();
  }
  private pump(): void {
    while (this.running < MAX_CONCURRENT_UPLOADS) {
      const next = this.entries.find((e) => e.view.status === "queued");
      if (!next) return;
      this.running++;
      next.view = { ...next.view, status: "preparing", error: null };
      this.emit();
      const run: Promise<void> = this.run(next).finally(() => {
        this.running--;
        this.runs.delete(run);
        this.pump();
      });
      this.runs.add(run);
    }
  }

  private async run(entry: Entry): Promise<void> {
    try {
      await this.prepare(entry);
      const prepared = entry.prepared as Prepared;
      const kind = entry.kind as MediaKind;
      this.patch(entry, { status: "uploading" });
      const event = this.options.eventId ? { event_id: this.options.eventId } : {};

      if (prepared.poster) {
        const poster = prepared.poster.blob;
        await this.uploadSlot(entry, "poster", poster, {
          filename: `${prepared.filename.replace(/\.[^.]+$/, "")}-poster.jpg`, mime: "image/jpeg", bytes: poster.size,
          kind: POSTER_PRESIGN_KIND, target: "poster", ...event,
        });
      }
      const original = await this.uploadSlot(entry, "original", prepared.blob, {
        filename: prepared.filename, mime: prepared.mime, bytes: prepared.blob.size, kind, target: "original", ...event,
      }, (fraction) => {
        if (entry.view.progress !== fraction) this.patch(entry, { progress: fraction });
      });

      if (!entry.completed) {
        this.patch(entry, { status: "finalizing", progress: 1 });
        const caption = entry.view.caption.trim();
        await this.deps.complete({
          media_id: original.mediaId, key: original.key, kind, mime: prepared.mime, bytes: prepared.blob.size, ...event,
          ...(prepared.width !== undefined && prepared.height !== undefined ? { width: prepared.width, height: prepared.height } : {}),
          ...(prepared.durationMs !== undefined ? { duration_ms: prepared.durationMs } : {}),
          // Videos always send poster_key: the uploaded poster's key, or null when extraction failed.
          ...(kind === "video" ? { poster_key: entry.poster?.key ?? null } : {}),
          ...(caption ? { caption } : {}),
        });
        entry.completed = true;
      }
      this.patch(entry, { status: "done", progress: 1, error: null, retryable: false });
    } catch (error) {
      this.patch(entry, { status: "error", error: safeMessage(error), retryable: true });
    }
  }

  private async prepare(entry: Entry): Promise<void> {
    if (entry.prepared) return;
    let blob: Blob = entry.file;
    let filename = entry.file.name;
    let mime = entry.mime;
    if (entry.needsHeic) {
      const converted = await this.deps.convertHeic(entry.file);
      if (converted.size > SIZE_LIMITS.photo) throw new OversizeAfterConversion(converted.size);
      blob = converted;
      filename = converted.name;
      mime = "image/jpeg";
    }
    const prepared: Prepared = { blob, filename, mime, poster: null };
    if (entry.kind === "photo") {
      const size = await this.deps.readImageSize(blob).catch(() => null);
      if (size) Object.assign(prepared, size);
      this.patch(entry, { previewBlob: blob });
    } else if (entry.kind === "video") {
      const poster = await this.deps.extractPoster(blob).catch((): PosterResult => ({ status: "fallback", reason: "error" }));
      if (poster.status === "ready") {
        prepared.poster = poster;
        prepared.width = poster.videoWidth;
        prepared.height = poster.videoHeight;
        if (poster.durationMs !== null) prepared.durationMs = poster.durationMs;
        this.patch(entry, { posterState: "ready", previewBlob: poster.blob });
      } else {
        this.patch(entry, { posterState: "fallback" });
      }
    }
    entry.prepared = prepared;
  }

  /** Presign (reusing an unexpired slot) and PUT. A slot already uploaded is never uploaded again. */
  private async uploadSlot(
    entry: Entry, which: "poster" | "original", blob: Blob, request: MediaPresignRequest, onProgress?: (fraction: number) => void,
  ): Promise<Slot> {
    let slot = entry[which];
    if (slot?.uploaded) return slot;
    if (!slot || slot.expiresAt - this.deps.now() < PRESIGN_SAFETY_MS) {
      const presigned = await this.deps.presign(request);
      slot = {
        mediaId: presigned.media_id, key: presigned.key, url: presigned.upload_url,
        headers: presigned.upload_headers, expiresAt: Date.parse(presigned.expires_at), uploaded: false,
      };
      entry[which] = slot;
    }
    await this.deps.put({ url: slot.url, headers: slot.headers, body: blob, onProgress });
    slot.uploaded = true;
    return slot;
  }
}
