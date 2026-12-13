/** Classification and size rules for uploads. Pure functions, no DOM, easy to test. */

export const KIB = 1024;
export const MIB = 1024 * KIB;
export const GIB = 1024 * MIB;

export type MediaKind = "photo" | "video" | "document";

/** Documented limits: photo 25 MiB, video 2 GiB, document 50 MiB. */
export const SIZE_LIMITS: Record<MediaKind, number> = {
  photo: 25 * MIB,
  video: 2 * GIB,
  document: 50 * MIB,
};

const KIND_LABEL: Record<MediaKind, string> = { photo: "Photos", video: "Videos", document: "Documents" };

const MIME_KIND: Record<string, MediaKind> = {
  "image/jpeg": "photo",
  "image/png": "photo",
  "image/webp": "photo",
  "image/heic": "photo",
  "image/heif": "photo",
  "video/mp4": "video",
  "video/quicktime": "video",
  "video/webm": "video",
  "application/pdf": "document",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "document", // DOCX
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "document", // PPTX
};
const HEIC_MIMES = new Set(["image/heic", "image/heif", "image/heic-sequence", "image/heif-sequence"]);

// Only consulted when the browser reports no MIME type (common for .heic on desktop browsers).
const EXTENSION_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

/** Value for <input accept>. */
export const ACCEPT_ATTRIBUTE = [...Object.keys(MIME_KIND), ".heic", ".heif"].join(",");

export interface FileLike {
  name: string;
  type: string;
  size: number;
}

export type Classification =
  | { ok: true; kind: MediaKind; mime: string; needsHeicConversion: boolean }
  | { ok: false; reason: "unsupported_type" | "empty" | "too_large"; message: string };

export function formatBytes(bytes: number): string {
  const units: [number, string][] = [[GIB, "GiB"], [MIB, "MiB"], [KIB, "KiB"]];
  for (const [size, label] of units) {
    if (bytes >= size) {
      const value = bytes / size;
      return `${Number.isInteger(value) ? value : value.toFixed(1)} ${label}`;
    }
  }
  return `${bytes} B`;
}

export function resolveMime(file: Pick<FileLike, "name" | "type">): string {
  const type = file.type.trim().toLowerCase();
  if (type && type !== "application/octet-stream") return type;
  const ext = file.name.includes(".") ? file.name.split(".").pop()?.toLowerCase() ?? "" : "";
  return EXTENSION_MIME[ext] ?? type;
}

/** Classifies by MIME type (extension only as a fallback for empty types) and enforces size limits. */
export function classifyFile(file: FileLike): Classification {
  const mime = resolveMime(file);
  const kind = MIME_KIND[mime];
  if (!kind) {
    return {
      ok: false,
      reason: "unsupported_type",
      message: `“${file.name}” isn’t a supported format. Use photos (JPEG, PNG, WebP, HEIC, HEIF), videos (MP4, MOV, WebM) or documents (PDF, DOCX, PPTX).`,
    };
  }
  if (file.size <= 0) {
    return { ok: false, reason: "empty", message: `“${file.name}” is empty.` };
  }
  const limit = SIZE_LIMITS[kind];
  if (file.size > limit) {
    return {
      ok: false,
      reason: "too_large",
      message: `“${file.name}” is ${formatBytes(file.size)}. ${KIND_LABEL[kind]} can be up to ${formatBytes(limit)}.`,
    };
  }
  return { ok: true, kind, mime: HEIC_MIMES.has(mime) ? "image/heic" : mime, needsHeicConversion: HEIC_MIMES.has(mime) };
}
