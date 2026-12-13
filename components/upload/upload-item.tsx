"use client";

import { useEffect, useState } from "react";
import { formatBytes } from "./file-rules";
import { PosterFallback } from "./poster-fallback";
import type { UploadItemView } from "./upload-queue";

function Thumb({ item }: { item: UploadItemView }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!item.previewBlob) return setUrl(null);
    const objectUrl = URL.createObjectURL(item.previewBlob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [item.previewBlob]);

  const box = "h-16 w-16 shrink-0 rounded-md";
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element -- local blob preview, not optimisable
    return <img src={url} alt="" className={`${box} object-cover shadow-sm ring-1 ring-stone-900/10`} />;
  }
  if (item.kind === "video" && item.posterState === "fallback") return <PosterFallback className={box} />;
  return (
    <div className={`${box} flex items-center justify-center bg-stone-200 text-xs font-medium text-stone-600`} aria-hidden>
      {item.kind === "document" ? (item.name.split(".").pop() ?? "DOC").slice(0, 4).toUpperCase() : item.status === "rejected" ? "✕" : "…"}
    </div>
  );
}

const STATUS_TEXT: Record<UploadItemView["status"], string> = {
  queued: "Waiting for a free slot…",
  preparing: "Getting ready…",
  uploading: "Uploading…",
  finalizing: "Saving to the archive…",
  done: "Added to the archive",
  error: "Upload failed",
  rejected: "Can’t upload this file",
};

interface Props {
  item: UploadItemView;
  onCaptionChange(id: string, caption: string): void;
  onRetry(id: string): void;
  onRemove(id: string): void;
}

export function UploadItem({ item, onCaptionChange, onRetry, onRemove }: Props) {
  const percent = Math.round(item.progress * 100);
  const inFlight = item.status === "preparing" || item.status === "uploading" || item.status === "finalizing";
  const failed = item.status === "error" || item.status === "rejected";
  return (
    <li className={`rounded-lg border p-3 shadow-sm ${failed ? "border-red-300 bg-red-50" : "border-stone-300 bg-white"}`}>
      <div className="flex gap-3">
        <Thumb item={item} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-stone-900" title={item.name}>{item.name}</p>
          <p className="text-xs text-stone-600">
            {item.kind ?? "file"} · {formatBytes(item.bytes)} · {STATUS_TEXT[item.status]}
            {item.status === "uploading" ? ` ${percent}%` : ""}
          </p>
          {item.kind === "video" && item.posterState === "fallback" && (
            <p className="mt-1 text-xs text-amber-800">No preview frame could be made. The video will show a placeholder.</p>
          )}
        </div>
        {(failed || item.status === "done" || item.status === "queued") && (
          <button
            type="button"
            onClick={() => onRemove(item.id)}
            className="h-11 w-11 shrink-0 rounded-md text-stone-500 hover:bg-stone-100 hover:text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
            aria-label={`Remove ${item.name}`}
          >
            ✕
          </button>
        )}
      </div>

      {item.status !== "rejected" && (
        <input
          type="text"
          value={item.caption}
          onChange={(e) => onCaptionChange(item.id, e.target.value)}
          disabled={item.status === "done" || item.status === "finalizing"}
          placeholder="Add a caption (optional)"
          aria-label={`Caption for ${item.name}`}
          className="mt-3 h-11 w-full rounded-md border border-stone-300 bg-stone-50 px-3 text-base text-stone-900 placeholder:text-stone-400 disabled:opacity-60"
        />
      )}

      {inFlight && (
        <div
          role="progressbar"
          aria-label={`Upload progress for ${item.name}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="mt-3 h-2 overflow-hidden rounded-full bg-stone-200"
        >
          <div className="h-full rounded-full bg-amber-600 transition-[width] duration-150" style={{ width: `${percent}%` }} />
        </div>
      )}

      {item.error && (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 text-sm text-red-800">
          <span className="min-w-0 flex-1">{item.error}</span>
          {item.retryable && (
            <button
              type="button"
              onClick={() => onRetry(item.id)}
              className="h-11 rounded-md bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-900"
            >
              Retry
            </button>
          )}
        </div>
      )}
    </li>
  );
}
