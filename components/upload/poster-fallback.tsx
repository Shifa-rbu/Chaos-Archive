/** Designed stand-in shown when a video has no poster (extraction failed or timed out). */
export function PosterFallback({ className = "" }: { className?: string }) {
  return (
    <div
      role="img"
      aria-label="No preview for this video"
      className={`relative flex items-center justify-center overflow-hidden rounded-md border-2 border-dashed border-amber-700/40 bg-amber-100 ${className}`}
    >
      <div className="absolute inset-y-0 left-0 w-2 bg-[repeating-linear-gradient(to_bottom,transparent_0_5px,rgba(120,53,15,0.35)_5px_9px)]" aria-hidden />
      <div className="absolute inset-y-0 right-0 w-2 bg-[repeating-linear-gradient(to_bottom,transparent_0_5px,rgba(120,53,15,0.35)_5px_9px)]" aria-hidden />
      <svg viewBox="0 0 24 24" className="h-6 w-6 text-amber-800" fill="currentColor" aria-hidden>
        <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10-6.5a1 1 0 0 0 0-1.72l-10-6.5A1 1 0 0 0 8 5.5Z" />
      </svg>
    </div>
  );
}
