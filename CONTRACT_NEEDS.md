# SHIFA-FE-001: what `lib/api/**` expects from `@/types/contract`

Khudaija owns `types/contract.ts`. This file only lists what the client, mocks, and tests import.
Convention assumed: every wire object `Foo` has a zod schema `FooSchema` and `type Foo = z.infer<typeof FooSchema>`.
Response schemas that do not exist yet, or are named differently, should be reconciled by Khudaija; the client needs only the names below.

## Schemas used at runtime
`ApiErrorBodySchema`, `EventSchema`, `EventResponseSchema`, `EventDetailResponseSchema`, `MediaPresignResponseSchema`,
`MediaResponseSchema`, `MediaUrlResponseSchema`, `MediaDownloadResponseSchema`, `MediaSweepResponseSchema`,
`MemoriesResponseSchema`, `MagicLinkResponseSchema`, `MembersResponseSchema`, `MemberResponseSchema`,
`SearchResponseSchema`, `GalleryResponseSchema`, `TimelineResponseSchema`, `CollectionsResponseSchema`,
`CollectionResponseSchema`, `CollectionItemResponseSchema`, `StickerResponseSchema`, `MomentsResponseSchema`, `MomentResponseSchema`

## Types used at compile time
Requests: `CreateEventRequest`, `UpdateEventRequest`, `MediaPresignRequest`, `MediaCompleteRequest`, `UpdateMediaRequest`,
`MagicLinkRequest`, `CreateMemberRequest`, `UpdateMemberRequest`, `CreateCollectionRequest`, `UpdateCollectionRequest`,
`AddCollectionItemRequest`, `CreateStickerRequest`, `CreateMomentRequest`, `UpdateMomentRequest`
Query: `GalleryQuery` (keys: `year`, `semester`, `location`, `kind`, `event_id`, `collection_id`, `cursor`, `limit`; all optional)
Responses: the `z.infer` type of each response schema above (`EventResponse`, `EventDetailResponse`, `MediaPresignResponse`,
`MediaResponse`, `MediaUrlResponse`, `MediaDownloadResponse`, `MediaSweepResponse`, `MemoriesResponse`, `MagicLinkResponse`,
`MembersResponse`, `MemberResponse`, `SearchResponse`, `GalleryResponse`, `TimelineResponse`, `CollectionsResponse`,
`CollectionResponse`, `CollectionItemResponse`, `StickerResponse`, `MomentsResponse`, `MomentResponse`) and `ApiErrorBody`
(`{ error: { code: string; message: string; details: object | null } }`)

## Fixture shapes the mocks assume (the spec did not define these; adjust fixtures or contract to match)
- `Event`: `id, slug, title, event_date, event_end_date|null, location|null, description|null, notes|null, created_at, updated_at`
- `EventDetail` = `Event` + `media: GalleryItem[]` + `stickers: Sticker[]`
- `Media` (client-facing, no `storage_key`/`poster_key`): `id, event_id|null, kind, mime, bytes, width|null, height|null, duration_ms|null, caption|null, created_at`
- `GalleryItem` = `Media` + `thumb_url, event_title, event_date, location|null, semester`; gallery `facets` = `{ years, semesters, locations, kinds }`, each `{ value, count }[]`
- Memory item: `{ type: "media"|"event"|"moment", id, title, caption|null, date, thumb_url|null, event_id|null }`
- Timeline entry: `{ event_id, slug, title, event_date, event_end_date|null, location|null, semester, media_count, cover_thumb_url|null }`
- `Member`: `id, email, display_name, role ("admin"|"member"), created_at`; `Collection`: `id, slug, title, description|null, item_count, created_at, updated_at`;
  collection item: `{ collection_id, media_id, added_at }`; `Sticker`: `id, event_id, sticker, x_pct, y_pct, rotation_deg, created_at`;
  `Moment`: `id, title, body, occurred_on, created_at, updated_at`
- `events-list.json` is a plain array of `Event`. The spec lists no `GET /api/events`, so no client function exists for it; it is a shared fixture only.

## Minimal setup Khudaija must add (Shifa does not own these files)
- devDependency `vitest`; `zod` as a dependency (used by the contract); `@types/node`
- `vitest.config.ts` with `resolve.alias: { "@": <repo root> }` and `test.include: ["lib/**/*.spec.ts"]`
- `"test": "vitest run"` in `package.json` scripts
- `"resolveJsonModule": true` in `tsconfig.json` (Next's default already sets it) and `"@/*": ["./*"]` in `paths`
