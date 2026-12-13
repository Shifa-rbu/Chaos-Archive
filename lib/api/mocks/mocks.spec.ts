import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z, type ZodType } from "zod";
import {
  CollectionItemResponseSchema,
  CollectionResponseSchema,
  CollectionsResponseSchema,
  EventDetailResponseSchema,
  EventResponseSchema,
  EventSchema,
  GalleryResponseSchema,
  MagicLinkResponseSchema,
  MediaDownloadResponseSchema,
  MediaPresignResponseSchema,
  MediaResponseSchema,
  MediaSweepResponseSchema,
  MediaUrlResponseSchema,
  MemberResponseSchema,
  MembersResponseSchema,
  MemoriesResponseSchema,
  MomentResponseSchema,
  MomentsResponseSchema,
  SearchResponseSchema,
  StickerResponseSchema,
  TimelineResponseSchema,
} from "@/types/contract";
import {
  MOCK_BANNER_TEXT,
  MOCK_DELAY_MS,
  MOCK_FIXTURE_NAMES,
  getMockBanner,
  isMockMode,
  loadMockFixture,
  loadMockGallery,
  loadMockMemories,
  resolveMockMode,
} from "./index";

const DIR = dirname(fileURLToPath(import.meta.url));

// One entry per fixture file: the contract schema that must accept it.
const SCHEMAS: Record<string, ZodType<unknown>> = {
  "events-list": z.array(EventSchema),
  "events-create": EventResponseSchema,
  "events-update": EventResponseSchema,
  "event-detail": EventDetailResponseSchema,
  "media-presign": MediaPresignResponseSchema,
  "media-complete": MediaResponseSchema,
  "media-url": MediaUrlResponseSchema,
  "media-update": MediaResponseSchema,
  "media-download": MediaDownloadResponseSchema,
  "media-sweep": MediaSweepResponseSchema,
  "memories-random": MemoriesResponseSchema,
  "memories-on-this-day": MemoriesResponseSchema,
  "auth-magic-link": MagicLinkResponseSchema,
  "members-list": MembersResponseSchema,
  "members-create": MemberResponseSchema,
  "members-update": MemberResponseSchema,
  "search-result": SearchResponseSchema,
  "gallery-page": GalleryResponseSchema,
  "gallery-200": GalleryResponseSchema,
  timeline: TimelineResponseSchema,
  "collections-list": CollectionsResponseSchema,
  "collections-create": CollectionResponseSchema,
  "collections-update": CollectionResponseSchema,
  "collections-add-item": CollectionItemResponseSchema,
  "stickers-create": StickerResponseSchema,
  "moments-list": MomentsResponseSchema,
  "moments-create": MomentResponseSchema,
  "moments-update": MomentResponseSchema,
};

const fileNames = readdirSync(DIR).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, "")).sort();
const readJson = (name: string): unknown => JSON.parse(readFileSync(join(DIR, `${name}.json`), "utf8"));

// `upload_headers` holds real HTTP header names (e.g. Content-Type), so its inner keys are exempt from key checks.
const OPAQUE_MAPS = new Set(["upload_headers"]);
function walk(value: unknown, visit: (key: string, val: unknown) => void): void {
  if (Array.isArray(value)) value.forEach((v) => walk(v, visit));
  else if (value !== null && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      visit(k, v);
      if (!OPAQUE_MAPS.has(k)) walk(v, visit);
    }
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("fixture inventory", () => {
  it("has the required named fixtures", () => {
    for (const name of ["memories-random", "events-list", "event-detail", "gallery-page", "search-result"]) {
      expect(fileNames).toContain(name);
    }
  });
  it("covers every JSON file with a schema and a loader (and vice versa)", () => {
    expect(Object.keys(SCHEMAS).sort()).toEqual(fileNames);
    expect([...MOCK_FIXTURE_NAMES].sort()).toEqual(fileNames);
  });
});

describe.each(fileNames)("fixture %s", (name) => {
  const data = readJson(name);
  it("validates against its contract schema", () => {
    const result = SCHEMAS[name].safeParse(data);
    expect(result.success, result.success ? "" : JSON.stringify(result.error.issues, null, 2)).toBe(true);
  });
  it("uses snake_case keys and never exposes storage_key or poster_key", () => {
    walk(data, (key) => {
      expect(key).toMatch(/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/);
      expect(key).not.toBe("storage_key");
      expect(key).not.toBe("poster_key");
    });
  });
  it("uses ISO-8601 UTC timestamps (Z) and YYYY-MM-DD event dates", () => {
    walk(data, (key, val) => {
      if (typeof val !== "string") return;
      if (key.endsWith("_at")) expect(val).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
      if (key === "event_date" || key === "event_end_date" || key === "occurred_on") expect(val).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
  });
  it("contains no placeholder text", () => {
    expect(JSON.stringify(data).toLowerCase()).not.toContain("lorem");
  });
});

describe("gallery-200 fixture", () => {
  const gallery = GalleryResponseSchema.parse(readJson("gallery-200")) as {
    items: { id: string; created_at: string }[];
    total: number;
  };
  it("has exactly 200 unique rows", () => {
    expect(gallery.items).toHaveLength(200);
    expect(gallery.total).toBe(200);
    expect(new Set(gallery.items.map((i) => i.id)).size).toBe(200);
  });
  it("is stable (seeded): first and last ids never change", () => {
    expect(gallery.items[0].id).toBe("a00000b3-0000-4000-8000-0000000000b3");
    expect(gallery.items[199].id).toBe("a0000009-0000-4000-8000-000000000009");
  });
});

describe("mock loading", () => {
  it("waits MOCK_DELAY_MS (150 ms) before resolving", async () => {
    expect(MOCK_DELAY_MS).toBe(150);
    vi.useFakeTimers();
    let settled = false;
    const pending = loadMockFixture("memories-random").then((v) => {
      settled = true;
      return v;
    });
    await vi.advanceTimersByTimeAsync(MOCK_DELAY_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const result = await pending;
    expect(settled).toBe(true);
    expect(MemoriesResponseSchema.safeParse(result).success).toBe(true);
  });

  it("returns independent copies, so callers cannot corrupt the fixture", async () => {
    const a = (await loadMockFixture("members-list")) as { members: unknown[] };
    a.members.length = 0;
    const b = (await loadMockFixture("members-list")) as { members: unknown[] };
    expect(b.members.length).toBeGreaterThan(0);
  });

  it("trims memories to the requested limit", async () => {
    const result = MemoriesResponseSchema.parse(await loadMockMemories(3)) as { items: unknown[] };
    expect(result.items).toHaveLength(3);
  });

  it("paginates the 200-row gallery with repeatable cursors", async () => {
    type Page = { items: { id: string }[]; next_cursor: string | null; total: number };
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = GalleryResponseSchema.parse(await loadMockGallery({ limit: 60, cursor })) as Page;
      seen.push(...page.items.map((i) => i.id));
      cursor = page.next_cursor ?? undefined;
    } while (cursor);
    expect(seen).toHaveLength(200);
    expect(new Set(seen).size).toBe(200);
  });

  it("filters the gallery by kind, year and event_id, and reports the filtered total", async () => {
    type Page = { items: { kind: string; event_date: string; event_id: string | null }[]; total: number };
    const videos = GalleryResponseSchema.parse(await loadMockGallery({ kind: "video", limit: 200 })) as Page;
    expect(videos.items.length).toBeGreaterThan(0);
    expect(videos.items.every((i) => i.kind === "video")).toBe(true);
    expect(videos.total).toBe(videos.items.length);

    const y2026 = GalleryResponseSchema.parse(await loadMockGallery({ year: 2026, limit: 200 })) as Page;
    expect(y2026.items.every((i) => i.event_date.startsWith("2026"))).toBe(true);

    const anEvent = videos.items[0].event_id ?? undefined;
    const byEvent = GalleryResponseSchema.parse(await loadMockGallery({ event_id: anEvent, limit: 200 })) as Page;
    expect(byEvent.items.every((i) => i.event_id === anEvent)).toBe(true);
  });
});

describe("mock mode is never enabled in production", () => {
  it("resolveMockMode: flag + production => false", () => {
    expect(resolveMockMode({ NEXT_PUBLIC_USE_MOCKS: "true", NODE_ENV: "production" })).toBe(false);
  });
  it("resolveMockMode: unknown or missing NODE_ENV => false (fail safe)", () => {
    expect(resolveMockMode({ NEXT_PUBLIC_USE_MOCKS: "true" })).toBe(false);
    expect(resolveMockMode({ NEXT_PUBLIC_USE_MOCKS: "true", NODE_ENV: "staging" })).toBe(false);
  });
  it("resolveMockMode: requires the exact string 'true'", () => {
    for (const v of [undefined, "", "1", "TRUE", "false", "yes"]) {
      expect(resolveMockMode({ NEXT_PUBLIC_USE_MOCKS: v, NODE_ENV: "development" })).toBe(false);
    }
    expect(resolveMockMode({ NEXT_PUBLIC_USE_MOCKS: "true", NODE_ENV: "development" })).toBe(true);
  });
  it("isMockMode reads the real environment and still refuses production", () => {
    vi.stubEnv("NEXT_PUBLIC_USE_MOCKS", "true");
    vi.stubEnv("NODE_ENV", "production");
    expect(isMockMode()).toBe(false);
    vi.stubEnv("NODE_ENV", "development");
    expect(isMockMode()).toBe(true);
  });
  it("banner reads exactly 'MOCK DATA' in development and is absent in production", () => {
    expect(MOCK_BANNER_TEXT).toBe("MOCK DATA");
    vi.stubEnv("NEXT_PUBLIC_USE_MOCKS", "true");
    vi.stubEnv("NODE_ENV", "development");
    expect(getMockBanner()).toBe("MOCK DATA");
    vi.stubEnv("NODE_ENV", "production");
    expect(getMockBanner()).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_USE_MOCKS", "false");
    vi.stubEnv("NODE_ENV", "development");
    expect(getMockBanner()).toBeNull();
  });
});
