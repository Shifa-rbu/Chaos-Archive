/**
 * Typed client for The Chaos Archive's same-origin /api routes.
 * Owner: Shifa (lib/api/**). Types and zod schemas come only from "@/types/contract".
 * Wire format: snake_case JSON; timestamps are ISO-8601 UTC ("...Z"); event dates are YYYY-MM-DD.
 */
import type { ZodType } from "zod";
import {
  ApiErrorBodySchema,
  CollectionItemResponseSchema,
  CollectionResponseSchema,
  CollectionsResponseSchema,
  EventDetailResponseSchema,
  EventResponseSchema,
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
  type AddCollectionItemRequest,
  type ApiErrorBody,
  type CollectionItemResponse,
  type CollectionResponse,
  type CollectionsResponse,
  type CreateCollectionRequest,
  type CreateEventRequest,
  type CreateMemberRequest,
  type CreateMomentRequest,
  type CreateStickerRequest,
  type EventDetailResponse,
  type EventResponse,
  type GalleryQuery,
  type GalleryResponse,
  type MagicLinkRequest,
  type MagicLinkResponse,
  type MediaCompleteRequest,
  type MediaDownloadResponse,
  type MediaPresignRequest,
  type MediaPresignResponse,
  type MediaResponse,
  type MediaSweepResponse,
  type MediaUrlResponse,
  type MemberResponse,
  type MembersResponse,
  type MemoriesResponse,
  type MomentResponse,
  type MomentsResponse,
  type SearchResponse,
  type StickerResponse,
  type TimelineResponse,
  type UpdateCollectionRequest,
  type UpdateEventRequest,
  type UpdateMediaRequest,
  type UpdateMemberRequest,
  type UpdateMomentRequest,
} from "@/types/contract";
import {
  isMockMode,
  loadMockFixture,
  loadMockGallery,
  loadMockMemories,
  waitMockDelay,
  type MockFixtureName,
} from "./mocks";

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export type ApiErrorKind = "api" | "network" | "invalid_response";

const FALLBACK_MESSAGE = "Something went wrong. Please try again.";
const NETWORK_MESSAGE = "Could not reach the server. Check your connection and try again.";
const INVALID_RESPONSE_MESSAGE = "The server sent a response we could not read. Please try again.";

/**
 * The only error type this client throws for request failures.
 * `code`/`message`/`details` come from the canonical API error body when the server sent one;
 * otherwise `code` is null and `message` is a fixed, safe string. Raw bodies and stack traces are never exposed.
 */
export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | null;
  readonly code: string | null;
  readonly details: ApiErrorBody["error"]["details"] | null;

  constructor(init: {
    kind: ApiErrorKind;
    status: number | null;
    code: string | null;
    message: string;
    details?: ApiErrorBody["error"]["details"] | null;
  }) {
    super(init.message);
    this.name = "ApiError";
    this.kind = init.kind;
    this.status = init.status;
    this.code = init.code;
    this.details = init.details ?? null;
  }
}

async function toApiError(response: Response): Promise<ApiError> {
  try {
    const parsed = ApiErrorBodySchema.safeParse(await response.json());
    if (parsed.success) {
      const { code, message, details } = parsed.data.error;
      return new ApiError({ kind: "api", status: response.status, code, message, details });
    }
  } catch {
    // Body was not JSON; fall through to the safe fallback.
  }
  return new ApiError({ kind: "api", status: response.status, code: null, message: FALLBACK_MESSAGE });
}

// ---------------------------------------------------------------------------
// Internal request helpers
// ---------------------------------------------------------------------------

type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE";
type QueryValue = string | number | boolean | null | undefined;
type QueryParams = Record<string, QueryValue>;

function buildUrl(path: string, query?: QueryParams): string {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

async function send(method: HttpMethod, path: string, query?: QueryParams, body?: unknown): Promise<Response> {
  const hasBody = body !== undefined;
  try {
    return await fetch(buildUrl(path, query), {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: hasBody ? { Accept: "application/json", "Content-Type": "application/json" } : { Accept: "application/json" },
      body: hasBody ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError({ kind: "network", status: null, code: null, message: NETWORK_MESSAGE });
  }
}

function parseOrThrow<T>(schema: ZodType<T>, raw: unknown, status: number | null): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError({ kind: "invalid_response", status, code: null, message: INVALID_RESPONSE_MESSAGE });
  }
  return parsed.data;
}

interface JsonRequest<T> {
  method: HttpMethod;
  path: string;
  query?: QueryParams;
  body?: unknown;
  schema: ZodType<T>;
  /** Produces the raw mock payload (already delayed); validated with the same schema as real responses. */
  mock: () => Promise<unknown>;
}

async function requestJson<T>(req: JsonRequest<T>): Promise<T> {
  if (isMockMode()) return parseOrThrow(req.schema, await req.mock(), 200);
  const response = await send(req.method, req.path, req.query, req.body);
  if (!response.ok) throw await toApiError(response);
  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw new ApiError({ kind: "invalid_response", status: response.status, code: null, message: INVALID_RESPONSE_MESSAGE });
  }
  return parseOrThrow(req.schema, raw, response.status);
}

/** For operations documented as 204 No Content. */
async function requestNoContent(method: HttpMethod, path: string, query?: QueryParams, body?: unknown): Promise<void> {
  if (isMockMode()) {
    await waitMockDelay();
    return;
  }
  const response = await send(method, path, query, body);
  if (!response.ok) throw await toApiError(response);
}

const seg = encodeURIComponent;
const fixture = (name: MockFixtureName) => () => loadMockFixture(name);

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

export function createEvent(body: CreateEventRequest): Promise<EventResponse> {
  return requestJson({ method: "POST", path: "/api/events", body, schema: EventResponseSchema, mock: fixture("events-create") });
}

export function updateEvent(id: string, body: UpdateEventRequest): Promise<EventResponse> {
  return requestJson({ method: "PATCH", path: `/api/events/${seg(id)}`, body, schema: EventResponseSchema, mock: fixture("events-update") });
}

/** DELETE /api/events/{id}?cascade=false — cascade defaults to false and is always sent explicitly. */
export function deleteEvent(id: string, options: { cascade?: boolean } = {}): Promise<void> {
  return requestNoContent("DELETE", `/api/events/${seg(id)}`, { cascade: options.cascade ?? false });
}

export function getEvent(id: string): Promise<EventDetailResponse> {
  return requestJson({ method: "GET", path: `/api/events/${seg(id)}`, schema: EventDetailResponseSchema, mock: fixture("event-detail") });
}

// ---------------------------------------------------------------------------
// Media
// ---------------------------------------------------------------------------

export function presignMedia(body: MediaPresignRequest): Promise<MediaPresignResponse> {
  return requestJson({ method: "POST", path: "/api/media/presign", body, schema: MediaPresignResponseSchema, mock: fixture("media-presign") });
}

/** May be answered with 200 (idempotent repeat) or 201 (new record); both resolve to `{ media }`. */
export function completeMedia(body: MediaCompleteRequest): Promise<MediaResponse> {
  return requestJson({ method: "POST", path: "/api/media/complete", body, schema: MediaResponseSchema, mock: fixture("media-complete") });
}

export function getMediaUrl(id: string): Promise<MediaUrlResponse> {
  return requestJson({ method: "GET", path: `/api/media/${seg(id)}/url`, schema: MediaUrlResponseSchema, mock: fixture("media-url") });
}

export function updateMedia(id: string, body: UpdateMediaRequest): Promise<MediaResponse> {
  return requestJson({ method: "PATCH", path: `/api/media/${seg(id)}`, body, schema: MediaResponseSchema, mock: fixture("media-update") });
}

export function deleteMedia(id: string): Promise<void> {
  return requestNoContent("DELETE", `/api/media/${seg(id)}`);
}

export function getMediaDownload(id: string): Promise<MediaDownloadResponse> {
  return requestJson({ method: "GET", path: `/api/media/${seg(id)}/download`, schema: MediaDownloadResponseSchema, mock: fixture("media-download") });
}

/** Admin-only. */
export function sweepMedia(): Promise<MediaSweepResponse> {
  return requestJson({ method: "POST", path: "/api/media/sweep", schema: MediaSweepResponseSchema, mock: fixture("media-sweep") });
}

// ---------------------------------------------------------------------------
// Memories
// ---------------------------------------------------------------------------

/** GET /api/memories/random?limit=7 — limit is an integer from 1 to 12. */
export function getRandomMemories(limit = 7): Promise<MemoriesResponse> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 12) {
    return Promise.reject(new RangeError("limit must be an integer from 1 to 12"));
  }
  return requestJson({
    method: "GET",
    path: "/api/memories/random",
    query: { limit },
    schema: MemoriesResponseSchema,
    mock: () => loadMockMemories(limit),
  });
}

export function getOnThisDayMemories(): Promise<MemoriesResponse> {
  return requestJson({ method: "GET", path: "/api/memories/on-this-day", schema: MemoriesResponseSchema, mock: fixture("memories-on-this-day") });
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

/** Public (no session). The server answers identically for known and unknown emails. */
export function requestMagicLink(body: MagicLinkRequest): Promise<MagicLinkResponse> {
  return requestJson({ method: "POST", path: "/api/auth/magic-link", body, schema: MagicLinkResponseSchema, mock: fixture("auth-magic-link") });
}

export function signOut(): Promise<void> {
  return requestNoContent("POST", "/api/auth/sign-out");
}

// ---------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------

export function listMembers(): Promise<MembersResponse> {
  return requestJson({ method: "GET", path: "/api/members", schema: MembersResponseSchema, mock: fixture("members-list") });
}

export function createMember(body: CreateMemberRequest): Promise<MemberResponse> {
  return requestJson({ method: "POST", path: "/api/members", body, schema: MemberResponseSchema, mock: fixture("members-create") });
}

export function updateMember(id: string, body: UpdateMemberRequest): Promise<MemberResponse> {
  return requestJson({ method: "PATCH", path: `/api/members/${seg(id)}`, body, schema: MemberResponseSchema, mock: fixture("members-update") });
}

// ---------------------------------------------------------------------------
// Search / gallery / timeline
// ---------------------------------------------------------------------------

/** GET /api/search?q=&limit= */
export function searchArchive(q: string, limit?: number): Promise<SearchResponse> {
  return requestJson({ method: "GET", path: "/api/search", query: { q, limit }, schema: SearchResponseSchema, mock: fixture("search-result") });
}

const GALLERY_QUERY_KEYS = ["year", "semester", "location", "kind", "event_id", "collection_id", "cursor", "limit"] as const;

/** GET /api/gallery — supports year, semester, location, kind, event_id, collection_id, cursor, limit. */
export function getGallery(query: GalleryQuery = {}): Promise<GalleryResponse> {
  const params: QueryParams = {};
  for (const key of GALLERY_QUERY_KEYS) params[key] = query[key];
  return requestJson({
    method: "GET",
    path: "/api/gallery",
    query: params,
    schema: GalleryResponseSchema,
    mock: () => loadMockGallery(query),
  });
}

export function getTimeline(): Promise<TimelineResponse> {
  return requestJson({ method: "GET", path: "/api/timeline", schema: TimelineResponseSchema, mock: fixture("timeline") });
}

// ---------------------------------------------------------------------------
// Collections
// ---------------------------------------------------------------------------

export function listCollections(): Promise<CollectionsResponse> {
  return requestJson({ method: "GET", path: "/api/collections", schema: CollectionsResponseSchema, mock: fixture("collections-list") });
}

export function createCollection(body: CreateCollectionRequest): Promise<CollectionResponse> {
  return requestJson({ method: "POST", path: "/api/collections", body, schema: CollectionResponseSchema, mock: fixture("collections-create") });
}

export function updateCollection(id: string, body: UpdateCollectionRequest): Promise<CollectionResponse> {
  return requestJson({ method: "PATCH", path: `/api/collections/${seg(id)}`, body, schema: CollectionResponseSchema, mock: fixture("collections-update") });
}

export function deleteCollection(id: string): Promise<void> {
  return requestNoContent("DELETE", `/api/collections/${seg(id)}`);
}

export function addCollectionItem(id: string, body: AddCollectionItemRequest): Promise<CollectionItemResponse> {
  return requestJson({
    method: "POST",
    path: `/api/collections/${seg(id)}/items`,
    body,
    schema: CollectionItemResponseSchema,
    mock: fixture("collections-add-item"),
  });
}

export function removeCollectionItem(id: string, mediaId: string): Promise<void> {
  return requestNoContent("DELETE", `/api/collections/${seg(id)}/items/${seg(mediaId)}`);
}

// ---------------------------------------------------------------------------
// Stickers
// ---------------------------------------------------------------------------

export function createSticker(body: CreateStickerRequest): Promise<StickerResponse> {
  return requestJson({ method: "POST", path: "/api/stickers", body, schema: StickerResponseSchema, mock: fixture("stickers-create") });
}

export function deleteSticker(id: string): Promise<void> {
  return requestNoContent("DELETE", `/api/stickers/${seg(id)}`);
}

// ---------------------------------------------------------------------------
// Moments
// ---------------------------------------------------------------------------

export function listMoments(): Promise<MomentsResponse> {
  return requestJson({ method: "GET", path: "/api/moments", schema: MomentsResponseSchema, mock: fixture("moments-list") });
}

export function createMoment(body: CreateMomentRequest): Promise<MomentResponse> {
  return requestJson({ method: "POST", path: "/api/moments", body, schema: MomentResponseSchema, mock: fixture("moments-create") });
}

export function updateMoment(id: string, body: UpdateMomentRequest): Promise<MomentResponse> {
  return requestJson({ method: "PATCH", path: `/api/moments/${seg(id)}`, body, schema: MomentResponseSchema, mock: fixture("moments-update") });
}

export function deleteMoment(id: string): Promise<void> {
  return requestNoContent("DELETE", `/api/moments/${seg(id)}`);
}
