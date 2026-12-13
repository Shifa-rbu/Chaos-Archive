import { afterEach, describe, expect, it, vi } from "vitest";
import { UploadHttpError, putWithProgress } from "./xhr";

class FakeXHR {
  static last: FakeXHR;
  method = "";
  url = "";
  headers: [string, string][] = [];
  sent: unknown = undefined;
  status = 0;
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  onabort: (() => void) | null = null;
  constructor() { FakeXHR.last = this; }
  open(method: string, url: string) { this.method = method; this.url = url; }
  setRequestHeader(n: string, v: string) { this.headers.push([n, v]); }
  send(body: unknown) { this.sent = body; }
  abort() { this.onabort?.(); }
}

afterEach(() => vi.unstubAllGlobals());

describe("putWithProgress", () => {
  it("PUTs the blob to the presigned URL with exactly the returned headers and reports progress", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXHR);
    const progress: number[] = [];
    const body = new Blob(["bytes"]);
    const done = putWithProgress({
      url: "https://r2.example/upload?sig=1",
      headers: { "Content-Type": "image/jpeg", "x-amz-meta-source": "chaos" },
      body,
      onProgress: (f) => progress.push(f),
    });
    const xhr = FakeXHR.last;
    expect(xhr.method).toBe("PUT");
    expect(xhr.url).toBe("https://r2.example/upload?sig=1");
    expect(xhr.headers).toEqual([["Content-Type", "image/jpeg"], ["x-amz-meta-source", "chaos"]]);
    expect(xhr.sent).toBe(body);
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 25, total: 100 });
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 100, total: 100 });
    xhr.status = 200;
    xhr.onload?.();
    await done;
    expect(progress).toEqual([0.25, 1, 1]);
  });

  it("rejects with UploadHttpError on non-2xx and on network errors", async () => {
    vi.stubGlobal("XMLHttpRequest", FakeXHR);
    const bad = putWithProgress({ url: "https://r2.example/u", headers: {}, body: new Blob(["x"]) });
    FakeXHR.last.status = 403;
    FakeXHR.last.onload?.();
    await expect(bad).rejects.toMatchObject({ name: "UploadHttpError", status: 403 });

    const net = putWithProgress({ url: "https://r2.example/u", headers: {}, body: new Blob(["x"]) });
    FakeXHR.last.onerror?.();
    await expect(net).rejects.toBeInstanceOf(UploadHttpError);
  });
});
