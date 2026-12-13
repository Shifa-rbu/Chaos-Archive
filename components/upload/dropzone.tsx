"use client";

import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { ACCEPT_ATTRIBUTE } from "./file-rules";

export function Dropzone({ onFiles }: { onFiles(files: File[]): void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const files = Array.from(event.dataTransfer.files);
    if (files.length > 0) onFiles(files);
  };
  const handlePick = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length > 0) onFiles(files);
    event.target.value = ""; // allow picking the same file again after removing it
  };

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`flex flex-col items-center gap-3 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
        dragging ? "border-amber-600 bg-amber-100" : "border-stone-400 bg-amber-50"
      }`}
    >
      <p className="text-base font-medium text-stone-900">Drop photos, videos or documents here</p>
      <p className="text-sm text-stone-600">or</p>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="h-12 rounded-lg bg-stone-900 px-6 text-base font-semibold text-white hover:bg-stone-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600"
      >
        Choose files
      </button>
      <input ref={inputRef} type="file" multiple accept={ACCEPT_ATTRIBUTE} onChange={handlePick} className="sr-only" tabIndex={-1} aria-label="Choose files to upload" />
      <p className="text-xs text-stone-600">Photos (JPEG, PNG, WebP, HEIC) up to 25 MiB · videos (MP4, MOV, WebM) up to 2 GiB · documents (PDF, DOCX, PPTX) up to 50 MiB</p>
    </div>
  );
}
