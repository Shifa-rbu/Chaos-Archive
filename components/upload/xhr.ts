/** Direct-to-R2 upload with progress. Bytes go to the presigned URL only, never to the app server. */

export class UploadHttpError extends Error {
  readonly status: number | null;
  constructor(status: number | null) {
    super(status === null ? "The upload was interrupted. Check your connection and retry." : `Storage rejected the upload (HTTP ${status}). Please retry.`);
    this.name = "UploadHttpError";
    this.status = status;
  }
}

export interface PutArgs {
  url: string;
  /** Sent exactly as returned by POST /api/media/presign — nothing added, nothing removed. */
  headers: Record<string, string>;
  body: Blob;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

export function putWithProgress({ url, headers, body, onProgress, signal }: PutArgs): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new UploadHttpError(null));
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress?.(Math.min(1, event.loaded / event.total));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(1);
        resolve();
      } else reject(new UploadHttpError(xhr.status));
    };
    xhr.onerror = () => reject(new UploadHttpError(null));
    xhr.ontimeout = () => reject(new UploadHttpError(null));
    xhr.onabort = () => reject(new UploadHttpError(null));
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(body);
  });
}

/** Mock-mode stand-in: presigned URLs in fixtures are fake, so just animate progress. */
export async function simulatePut({ onProgress }: PutArgs): Promise<void> {
  for (let step = 1; step <= 5; step++) {
    await new Promise((resolve) => setTimeout(resolve, 120));
    onProgress?.(step / 5);
  }
}
