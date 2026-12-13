import { completeMedia, presignMedia } from "@/lib/api/client";
import { isMockMode } from "@/lib/api/mocks";
import { convertHeicToJpeg } from "@/lib/client/heic";
import { extractVideoPoster } from "@/lib/client/poster";
import type { UploadDeps } from "./upload-queue";
import { putWithProgress, simulatePut } from "./xhr";

async function readImageSize(blob: Blob): Promise<{ width: number; height: number } | null> {
  try {
    const bitmap = await createImageBitmap(blob);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return null;
  }
}

/** Real dependencies: API client for presign/complete, XHR straight to R2 for bytes (simulated in mock mode). */
export function createBrowserDeps(): UploadDeps {
  return {
    presign: presignMedia,
    complete: completeMedia,
    put: (args) => (isMockMode() ? simulatePut(args) : putWithProgress(args)),
    extractPoster: (file) => extractVideoPoster(file),
    convertHeic: (file) => convertHeicToJpeg(file),
    readImageSize,
    now: () => Date.now(),
  };
}
