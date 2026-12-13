/**
 * Mock layer for lib/api. Everything here is development/test only.
 *
 * - Mocks are enabled only when NEXT_PUBLIC_USE_MOCKS === "true" AND NODE_ENV is "development" or "test".
 *   In production the flag is ignored (fail safe: real requests are used) — see resolveMockMode().
 * - Fixtures are loaded with dynamic import() so they never ship in the production bundle's main chunks.
 * - No fake data lives in UI components; UI reads getMockBanner() and renders the returned text.
 */

export const MOCK_DELAY_MS = 150;
export const MOCK_BANNER_TEXT = "MOCK DATA";

export interface MockEnv {
  NEXT_PUBLIC_USE_MOCKS?: string;
  NODE_ENV?: string;
}

/** Pure decision function so the production invariant is directly testable. */
export function resolveMockMode(env: MockEnv): boolean {
  if (env.NEXT_PUBLIC_USE_MOCKS !== "true") return false;
  // Allow-list rather than "not production": unknown/undefined environments stay on real requests.
  return env.NODE_ENV === "development" || env.NODE_ENV === "test";
}

/** Reads env at call time. Property accesses are literal so Next can inline them at build time. */
export function isMockMode(): boolean {
  return resolveMockMode({
    NEXT_PUBLIC_USE_MOCKS: process.env.NEXT_PUBLIC_USE_MOCKS,
    NODE_ENV: process.env.NODE_ENV,
  });
}

/** Text for the development-only banner, or null when mocks are off (always null in production). */
export function getMockBanner(): string | null {
  return isMockMode() ? MOCK_BANNER_TEXT : null;
}

const LOADERS = {
  "events-list": () => import("./events-list.json"),
  "events-create": () => import("./events-create.json"),
  "events-update": () => import("./events-update.json"),
  "event-detail": () => import("./event-detail.json"),
  "media-presign": () => import("./media-presign.json"),
  "media-complete": () => import("./media-complete.json"),
  "media-url": () => import("./media-url.json"),
  "media-update": () => import("./media-update.json"),
  "media-download": () => import("./media-download.json"),
  "media-sweep": () => import("./media-sweep.json"),
  "memories-random": () => import("./memories-random.json"),
  "memories-on-this-day": () => import("./memories-on-this-day.json"),
  "auth-magic-link": () => import("./auth-magic-link.json"),
  "members-list": () => import("./members-list.json"),
  "members-create": () => import("./members-create.json"),
  "members-update": () => import("./members-update.json"),
  "search-result": () => import("./search-result.json"),
  "gallery-page": () => import("./gallery-page.json"),
  "gallery-200": () => import("./gallery-200.json"),
  timeline: () => import("./timeline.json"),
  "collections-list": () => import("./collections-list.json"),
  "collections-create": () => import("./collections-create.json"),
  "collections-update": () => import("./collections-update.json"),
  "collections-add-item": () => import("./collections-add-item.json"),
  "stickers-create": () => import("./stickers-create.json"),
  "moments-list": () => import("./moments-list.json"),
  "moments-create": () => import("./moments-create.json"),
  "moments-update": () => import("./moments-update.json"),
} satisfies Record<string, () => Promise<{ default: unknown }>>;

export type MockFixtureName = keyof typeof LOADERS;
export const MOCK_FIXTURE_NAMES = Object.keys(LOADERS) as MockFixtureName[];

/** Resolves after MOCK_DELAY_MS. Also used for 204 operations that have no fixture. */
export function waitMockDelay(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, MOCK_DELAY_MS);
  });
}

async function readFixture(name: MockFixtureName): Promise<unknown> {
  const mod = await LOADERS[name]();
  return structuredClone(mod.default);
}

/** Returns a fresh copy of the named fixture after the artificial delay. Callers validate with zod. */
export async function loadMockFixture(name: MockFixtureName): Promise<unknown> {
  await waitMockDelay();
  return readFixture(name);
}

/** memories/random: honours `limit` by trimming the fixture's items. */
export async function loadMockMemories(limit: number): Promise<unknown> {
  await waitMockDelay();
  const raw = (await readFixture("memories-random")) as { items: unknown[] };
  return { ...raw, items: raw.items.slice(0, limit) };
}

interface MockGalleryRow {
  event_id: string | null;
  kind: string;
  location: string | null;
  semester: string;
  event_date: string;
}
export interface MockGalleryQuery {
  year?: string | number;
  semester?: string;
  location?: string;
  kind?: string;
  event_id?: string;
  collection_id?: string; // accepted but NOT applied in mock mode (fixtures carry no collection membership)
  cursor?: string;
  limit?: number;
}

const MOCK_GALLERY_DEFAULT_LIMIT = 24;
const CURSOR_PATTERN = /^c_(\d+)$/;

/** gallery: filters and paginates the committed 200-row fixture; cursors look like "c_<offset>". */
export async function loadMockGallery(query: MockGalleryQuery = {}): Promise<unknown> {
  await waitMockDelay();
  const raw = (await readFixture("gallery-200")) as { items: MockGalleryRow[] } & Record<string, unknown>;
  const rows = raw.items.filter(
    (row) =>
      (query.year === undefined || row.event_date.slice(0, 4) === String(query.year)) &&
      (query.semester === undefined || row.semester === query.semester) &&
      (query.location === undefined || row.location === query.location) &&
      (query.kind === undefined || row.kind === query.kind) &&
      (query.event_id === undefined || row.event_id === query.event_id),
  );
  const match = query.cursor === undefined ? null : CURSOR_PATTERN.exec(query.cursor);
  const offset = match ? Number(match[1]) : 0;
  const limit = query.limit ?? MOCK_GALLERY_DEFAULT_LIMIT;
  const end = offset + limit;
  return {
    ...raw,
    items: rows.slice(offset, end),
    next_cursor: end < rows.length ? `c_${end}` : null,
    total: rows.length,
  };
}
