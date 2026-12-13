import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  createEvent,
  deleteEvent,
  getGallery,
  getRandomMemories,
  requestMagicLink,
  signOut,
} from "./client";
import eventsCreate from "./mocks/events-create.json";
import magicLink from "./mocks/auth-magic-link.json";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("NEXT_PUBLIC_USE_MOCKS", "false");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("real requests", () => {
  it("sends JSON to the exact route and parses the documented response", async () => {
    fetchMock.mockResolvedValue(json(eventsCreate, 201));
    const body = { title: "Nagpur Startup Weekend Hack", event_date: "2026-05-30" };
    const result = await createEvent(body);
    expect(result.event.title).toBe("Nagpur Startup Weekend Hack");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/events");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual(body);
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
  });

  it("DELETE sends cascade=false by default and resolves on 204", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(deleteEvent("abc")).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/events/abc?cascade=false");
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe("DELETE");
  });

  it("sign-out handles 204 with no body", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(signOut()).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/sign-out");
  });

  it("magic-link returns the fixed response", async () => {
    fetchMock.mockResolvedValue(json(magicLink));
    const result = await requestMagicLink({ email: "someone@example.com" });
    expect(result.sent).toBe(true);
    expect(result.message).toBe("if that email is on the list, a link is on its way");
  });

  it("serialises gallery query keys and skips undefined ones", async () => {
    fetchMock.mockResolvedValue(json({ items: [], next_cursor: null, total: 0, facets: { years: [], semesters: [], locations: [], kinds: [] } }));
    await getGallery({ year: 2026, kind: "photo", limit: 24 });
    const url = new URL(fetchMock.mock.calls[0][0] as string, "http://localhost");
    expect(url.pathname).toBe("/api/gallery");
    expect(url.searchParams.get("year")).toBe("2026");
    expect(url.searchParams.get("kind")).toBe("photo");
    expect(url.searchParams.get("limit")).toBe("24");
    expect(url.searchParams.has("cursor")).toBe(false);
  });

  it("rejects an out-of-range memories limit before any request", async () => {
    await expect(getRandomMemories(0)).rejects.toBeInstanceOf(RangeError);
    await expect(getRandomMemories(13)).rejects.toBeInstanceOf(RangeError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("errors", () => {
  it("maps the canonical error body to ApiError", async () => {
    fetchMock.mockResolvedValue(json({ error: { code: "not_found", message: "That event does not exist.", details: null } }, 404));
    const err = await createEvent({ title: "x", event_date: "2026-01-01" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    const apiErr = err as ApiError;
    expect(apiErr.kind).toBe("api");
    expect(apiErr.status).toBe(404);
    expect(apiErr.code).toBe("not_found");
    expect(apiErr.message).toBe("That event does not exist.");
    expect(apiErr.details).toBeNull();
  });

  it("never leaks a non-canonical server body or stack trace", async () => {
    fetchMock.mockResolvedValue(new Response("Error: boom\n    at handler (/srv/app/route.ts:12:5)", { status: 500 }));
    const err = (await deleteEvent("abc").catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBeNull();
    expect(err.status).toBe(500);
    expect(err.message).not.toContain("boom");
    expect(err.message).not.toContain("route.ts");
  });

  it("wraps network failures", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const err = (await signOut().catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.kind).toBe("network");
    expect(err.status).toBeNull();
  });

  it("flags responses that do not match the documented shape", async () => {
    fetchMock.mockResolvedValue(json({ unexpected: true }));
    const err = (await createEvent({ title: "x", event_date: "2026-01-01" }).catch((e: unknown) => e)) as ApiError;
    expect(err.kind).toBe("invalid_response");
  });
});

describe("mock mode", () => {
  it("serves fixtures without calling fetch in development", async () => {
    vi.stubEnv("NEXT_PUBLIC_USE_MOCKS", "true");
    vi.stubEnv("NODE_ENV", "development");
    const result = await getRandomMemories(4);
    expect(result.items).toHaveLength(4);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("ignores the flag in production and makes a real request", async () => {
    vi.stubEnv("NEXT_PUBLIC_USE_MOCKS", "true");
    vi.stubEnv("NODE_ENV", "production");
    fetchMock.mockResolvedValue(json(eventsCreate, 201));
    await createEvent({ title: "x", event_date: "2026-01-01" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
