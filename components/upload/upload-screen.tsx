"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { getEvent } from "@/lib/api/client";
import { getMockBanner } from "@/lib/api/mocks";
import { createBrowserDeps } from "./deps";
import { Dropzone } from "./dropzone";
import { UploadItem } from "./upload-item";
import { UploadQueue } from "./upload-queue";

const ACTIVE = new Set(["queued", "preparing", "uploading", "finalizing"]);

export function UploadScreen({ eventId }: { eventId?: string }) {
  const [queue] = useState(() => new UploadQueue(createBrowserDeps(), { eventId }));
  const items = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
  const [eventTitle, setEventTitle] = useState<string | null>(null);
  const banner = getMockBanner();

  useEffect(() => {
    if (!eventId) return;
    let cancelled = false;
    getEvent(eventId).then((r) => !cancelled && setEventTitle(r.event.title)).catch(() => undefined);
    return () => { cancelled = true; };
  }, [eventId]);

  const active = items.some((i) => ACTIVE.has(i.status));
  useEffect(() => {
    if (!active) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active]);

  const done = items.filter((i) => i.status === "done").length;
  const failed = items.filter((i) => i.status === "error" || i.status === "rejected").length;

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-6">
      {banner && <p className="self-start rounded bg-fuchsia-700 px-2 py-1 text-xs font-bold tracking-wide text-white">{banner}</p>}
      <header>
        <h1 className="text-2xl font-semibold text-stone-900">Add to the archive</h1>
        <p className="text-sm text-stone-700">
          {eventId ? `Adding to ${eventTitle ?? "this event"}.` : "These won’t be attached to an event yet."}
        </p>
      </header>

      <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        <strong>Heads up:</strong> keep this screen open while big videos upload
      </p>

      <Dropzone onFiles={(files) => queue.add(files)} />

      {items.length > 0 && (
        <section aria-label="Upload queue" className="flex flex-col gap-3">
          <p className="text-sm text-stone-700" aria-live="polite">
            {done} of {items.length} added{failed > 0 ? ` · ${failed} need attention` : ""}
          </p>
          <ul className="flex flex-col gap-3">
            {items.map((item) => (
              <UploadItem
                key={item.id}
                item={item}
                onCaptionChange={(id, caption) => queue.setCaption(id, caption)}
                onRetry={(id) => queue.retry(id)}
                onRemove={(id) => queue.remove(id)}
              />
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
