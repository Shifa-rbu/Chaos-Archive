/**
 * HEIC/HEIF -> JPEG conversion, in the browser, before upload.
 *
 * STATUS: NOT WIRED TO A CONVERTER YET — needs team approval of a new dependency (see below).
 * Until a converter is supplied, HEIC/HEIF files fail with a visible, retry-able error and are never uploaded
 * unconverted. There is deliberately no import of an uninstalled package here, and no type-suppression comment hiding one.
 *
 * Dependency needing Khudaija's / the team's approval (package.json is not ours to change):
 *   - package: `heic2any`
 *   - licence: MIT per its package metadata, as far as I know — but it bundles libheif compiled to WebAssembly,
 *     and libheif is LGPL-3.0. Someone must verify both licences are acceptable for this project before approving.
 *   - cost: the WASM payload is large (roughly a megabyte or more), so it must stay lazy-loaded (dynamic import).
 *
 * Once approved and installed, enable conversion by replacing `defaultConverter` below with:
 *
 *   const defaultConverter: HeicConverter = async (blob) => {
 *     const { default: heic2any } = await import("heic2any");
 *     const out = await heic2any({ blob, toType: "image/jpeg", quality: 0.9 });
 *     const first = Array.isArray(out) ? out[0] : out;
 *     if (!first) throw new Error("empty conversion result");
 *     return first;
 *   };
 *
 * (Other libraries work too: any function from Blob to a JPEG Blob satisfies HeicConverter.)
 */

export class HeicConversionError extends Error {
  constructor(message = "This HEIC photo couldn’t be converted to JPEG. Try exporting it as JPEG and upload again.") {
    super(message);
    this.name = "HeicConversionError";
  }
}

export const HEIC_UNAVAILABLE_MESSAGE =
  "HEIC photos can’t be converted yet. Export this one as JPEG and upload it again.";

export type HeicConverter = (blob: Blob) => Promise<Blob>;

class HeicConverterUnavailable extends Error {}

const HEIC_TYPES = new Set(["image/heic", "image/heif", "image/heic-sequence", "image/heif-sequence"]);

export function isHeic(file: { name: string; type: string }): boolean {
  const type = file.type.trim().toLowerCase();
  if (HEIC_TYPES.has(type)) return true;
  if (type && type !== "application/octet-stream") return false;
  return /\.(heic|heif)$/i.test(file.name);
}

/** Placeholder until a converter dependency is approved. Always fails, visibly. */
const defaultConverter: HeicConverter = async () => {
  throw new HeicConverterUnavailable();
};

/** Returns a new JPEG File named like the original with a .jpg extension. Throws HeicConversionError on failure. */
export async function convertHeicToJpeg(file: File, convert: HeicConverter = defaultConverter): Promise<File> {
  let jpeg: Blob;
  try {
    jpeg = await convert(file);
  } catch (error) {
    throw new HeicConversionError(error instanceof HeicConverterUnavailable ? HEIC_UNAVAILABLE_MESSAGE : undefined);
  }
  if (jpeg.size === 0) throw new HeicConversionError();
  const name = file.name.replace(/\.(heic|heif)$/i, "") + ".jpg";
  return new File([jpeg], name, { type: "image/jpeg", lastModified: file.lastModified });
}
