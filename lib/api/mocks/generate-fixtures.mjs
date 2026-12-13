#!/usr/bin/env node
// Deterministic fixture generator for lib/api/mocks/*.json (seeded, repeatable).
// Run from the repo root:  node lib/api/mocks/generate-fixtures.mjs
// Output is committed; re-running must produce byte-identical files.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = dirname(fileURLToPath(import.meta.url));
const BASE = "https://mock.chaos-archive.example";

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20250115);
const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const pad = (n, w = 2) => String(n).padStart(w, "0");

// UUID-shaped ids that satisfy strict v4 validation: <p><7 hex>-0000-4000-8000-<12 hex>
const uid = (p, n) => `${p}${n.toString(16).padStart(7, "0")}-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const addDays = (d, n) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const semesterOf = (d) => `${Number(d.slice(5, 7)) <= 6 ? "Spring" : "Fall"} ${d.slice(0, 4)}`;
const write = (name, data) => writeFileSync(join(OUT, `${name}.json`), JSON.stringify(data, null, 2) + "\n");

// ---------- events (three semesters: Spring 2025, Fall 2025, Spring 2026) ----------
const RAW_EVENTS = [
  { n: 1, slug: "hacknagpur-24", title: "HackNagpur 24", event_date: "2025-02-15", event_end_date: "2025-02-16", location: "Nagpur",
    description: "Our first hackathon together: 24 hours, one borrowed whiteboard, and a campus-bus tracker nobody asked for.",
    notes: "Team name was decided at 1 a.m. and never recovered." },
  { n: 2, slug: "pune-codesprint", title: "Pune CodeSprint", event_date: "2025-03-22", event_end_date: "2025-03-23", location: "Pune",
    description: "Overnight train to Pune, a fee-splitting app prototype, and the best misal pav of the semester.",
    notes: "Second place in the fintech track." },
  { n: 3, slug: "mumbai-techfest-hack", title: "Mumbai Techfest Hack", event_date: "2025-04-12", event_end_date: null, location: "Mumbai",
    description: "One-day sprint inside a very loud festival hall. We built a lost-and-found board for hostels.",
    notes: null },
  { n: 4, slug: "hyderabad-build-week", title: "Hyderabad Build Week", event_date: "2025-09-13", event_end_date: "2025-09-14", location: "Hyderabad",
    description: "Fall semester opener: a study-group matcher, biryani at midnight, and one very stubborn database migration.",
    notes: "Khudaija fixed the migration at 4 a.m." },
  { n: 5, slug: "smart-campus-jam", title: "Smart Campus Jam", event_date: "2025-10-18", event_end_date: null, location: "Nagpur",
    description: "Home-city jam on campus infrastructure. We mapped every broken tube light in the hostel block.",
    notes: null },
  { n: 6, slug: "bengaluru-ai-jam", title: "Bengaluru AI Jam", event_date: "2025-11-22", event_end_date: "2025-11-23", location: "Bengaluru",
    description: "Two days, one notes-summarizer for lecture recordings, and a demo that worked on the third try.",
    notes: "Shifa presented; the judges asked about offline mode." },
  { n: 7, slug: "indore-devjam", title: "Indore DevJam", event_date: "2026-02-07", event_end_date: "2026-02-08", location: "Indore",
    description: "Spring 2026 kickoff. We shipped an attendance-streak tracker and ate poha at every possible hour.",
    notes: null },
  { n: 8, slug: "raipur-open-source-sprint", title: "Raipur Open Source Sprint", event_date: "2026-03-14", event_end_date: null, location: "Raipur",
    description: "A calmer day of pull requests, first-time contributors, and stickers on every laptop lid.",
    notes: "Three merged PRs between us." },
  { n: 9, slug: "chaos-finale-hack", title: "Chaos Finale Hack", event_date: "2026-04-25", event_end_date: "2026-04-26", location: "Nagpur",
    description: "The last hackathon of the third semester, back home in Nagpur, with the whole archive idea born at 2 a.m.",
    notes: "This is where The Chaos Archive started." },
];
const events = RAW_EVENTS.map((e) => ({
  id: uid("e", e.n),
  slug: e.slug,
  title: e.title,
  event_date: e.event_date,
  event_end_date: e.event_end_date,
  location: e.location,
  description: e.description,
  notes: e.notes,
  created_at: `${addDays(e.event_date, -1)}T18:30:00Z`,
  updated_at: `${addDays(e.event_end_date ?? e.event_date, 1)}T09:12:40Z`,
}));
const rawById = Object.fromEntries(RAW_EVENTS.map((e) => [uid("e", e.n), e]));

// ---------- 200-row gallery ----------
const TEMPLATES = [
  (e) => `Whiteboard full of half-erased architecture arrows at ${e.title}`,
  (e) => `Third chai of the night, ${e.location} edition`,
  () => "Demo rehearsal, forty minutes before judging",
  () => "The team name we regret choosing",
  () => "Wi-Fi password written on a pizza box",
  () => "Standup at 3 a.m. and nobody is standing",
  () => "Judges leaning in at our table",
  () => "Final commit pushed with ninety seconds to spare",
  () => "Sleeping bags under the registration desk",
  (e) => `Group selfie outside the venue gate in ${e.location}`,
  () => "Prototype running on exactly one working laptop",
  () => "Printed the pitch deck at a stationery shop nearby",
  () => "Sticker haul from the sponsor booth",
  () => "Walking back to the hostel at sunrise",
  () => "The roadmap we ignored by hour six",
  () => "Cold pizza, warm laptops",
  () => "Backup demo video saved the day",
  () => "Certificates and very tired smiles",
  (e) => `Night-market dinner in ${e.location}`,
  () => "Platform wait after the closing ceremony",
];
const DOC_CAPTIONS = [
  (e) => `Problem statement handout, ${e.title}`,
  () => "Submission checklist we followed exactly once",
  (e) => `Team registration confirmation for ${e.title}`,
  () => "Pitch deck export, final-final version",
];
const COUNTS = [24, 22, 20, 23, 21, 25, 22, 21, 22]; // sums to 200
const gallery = [];
let mid = 0;
events.forEach((ev, i) => {
  const raw = RAW_EVENTS[i];
  for (let j = 0; j < COUNTS[i]; j++) {
    mid++;
    const r = rand();
    const kind = r < 0.72 ? "photo" : r < 0.9 ? "video" : "document";
    const id = uid("a", mid);
    const [w, h] = kind === "photo" ? pick([[4032, 3024], [3024, 4032], [2560, 1440], [1920, 1080]])
      : kind === "video" ? pick([[1920, 1080], [1080, 1920]]) : [null, null];
    const day = raw.event_end_date && rand() < 0.5 ? raw.event_end_date : raw.event_date;
    const created_at = `${day}T${pad(int(8, 23))}:${pad(int(0, 59))}:${pad(int(0, 59))}Z`;
    const cap = j % 6 === 5 ? null
      : (kind === "document" ? DOC_CAPTIONS[(j + raw.n) % DOC_CAPTIONS.length] : TEMPLATES[(j * 7 + raw.n) % TEMPLATES.length])(raw);
    gallery.push({
      id,
      event_id: ev.id,
      kind,
      mime: kind === "photo" ? pick(["image/jpeg", "image/webp"]) : kind === "video" ? "video/mp4" : "application/pdf",
      bytes: kind === "photo" ? int(800_000, 6_500_000) : kind === "video" ? int(8_000_000, 180_000_000) : int(80_000, 2_500_000),
      width: w,
      height: h,
      duration_ms: kind === "video" ? int(6000, 95000) : null,
      caption: cap,
      created_at,
      thumb_url: `${BASE}/thumbs/${id}.jpg`,
      event_title: ev.title,
      event_date: ev.event_date,
      location: ev.location,
      semester: semesterOf(ev.event_date),
    });
  }
});
gallery.sort((a, b) => (a.event_date < b.event_date ? 1 : a.event_date > b.event_date ? -1
  : a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : a.id < b.id ? -1 : 1));

const tally = (rows, keyFn) => {
  const m = new Map();
  for (const r of rows) m.set(keyFn(r), (m.get(keyFn(r)) ?? 0) + 1);
  return m;
};
const facet = (rows, keyFn, order) => [...tally(rows, keyFn)].map(([value, count]) => ({ value, count })).sort(order);
const facets = {
  years: facet(gallery, (r) => r.event_date.slice(0, 4), (a, b) => (a.value < b.value ? 1 : -1)),
  semesters: facet(gallery, (r) => r.semester, (a, b) => {
    const k = (s) => `${s.value.split(" ")[1]}${s.value.startsWith("Spring") ? 1 : 2}`;
    return k(a) < k(b) ? 1 : -1;
  }),
  locations: facet(gallery, (r) => r.location, (a, b) => b.count - a.count || (a.value < b.value ? -1 : 1)),
  kinds: facet(gallery, (r) => r.kind, (a, b) => b.count - a.count || (a.value < b.value ? -1 : 1)),
};
const GALLERY_TOTAL = gallery.length;
if (GALLERY_TOTAL !== 200) throw new Error(`expected 200 gallery rows, got ${GALLERY_TOTAL}`);

const toMedia = (g) => ({
  id: g.id, event_id: g.event_id, kind: g.kind, mime: g.mime, bytes: g.bytes,
  width: g.width, height: g.height, duration_ms: g.duration_ms, caption: g.caption, created_at: g.created_at,
});
const ofEvent = (n) => gallery.filter((g) => g.event_id === uid("e", n));

// ---------- moments, members, collections, stickers ----------
const moments = [
  { n: 1, title: "The 3 a.m. demo that finally compiled", body: "After six failed builds the map screen loaded and all four of us screamed quietly so the other teams wouldn't hear.", occurred_on: "2025-02-16" },
  { n: 2, title: "Missed the last metro in Pune", body: "We split one auto four ways and still argued about whose turn it was to pay.", occurred_on: "2025-03-23" },
  { n: 3, title: "Judges asked about offline mode", body: "Shifa had exactly one slide for it. It was the right slide.", occurred_on: "2025-11-22" },
  { n: 4, title: "Poha at 5 a.m. in Indore", body: "The stall owner remembered our order by the second morning.", occurred_on: "2026-02-08" },
  { n: 5, title: "First merged pull request", body: "A one-line typo fix, celebrated like a product launch.", occurred_on: "2026-03-14" },
  { n: 6, title: "The night The Chaos Archive got its name", body: "Somebody said our photo folders looked like an archive of chaos and the name stuck.", occurred_on: "2026-04-26" },
].map((m) => ({
  id: uid("d", m.n), title: m.title, body: m.body, occurred_on: m.occurred_on,
  created_at: `${addDays(m.occurred_on, 1)}T07:45:10Z`, updated_at: `${addDays(m.occurred_on, 1)}T07:45:10Z`,
}));

const members = [
  { n: 1, email: "khudaija@example.com", display_name: "Khudaija", role: "admin", created_at: "2025-01-10T08:00:00Z" },
  { n: 2, email: "shifa@example.com", display_name: "Shifa", role: "member", created_at: "2025-01-10T08:05:00Z" },
  { n: 3, email: "zoya@example.com", display_name: "Zoya", role: "member", created_at: "2025-01-11T10:20:00Z" },
  { n: 4, email: "hamza@example.com", display_name: "Hamza", role: "member", created_at: "2025-01-11T10:25:00Z" },
].map((m) => ({ id: uid("b", m.n), email: m.email, display_name: m.display_name, role: m.role, created_at: m.created_at }));

const collections = [
  { n: 1, slug: "night-shift-snacks", title: "Night Shift Snacks", description: "Every chai, pizza box and instant noodle that kept the build green.", item_count: 14 },
  { n: 2, slug: "demo-day-faces", title: "Demo Day Faces", description: "Nervous, proud and slightly delirious faces from every final presentation.", item_count: 9 },
  { n: 3, slug: "train-rides-home", title: "Train Rides Home", description: "Sleepy window seats and the post-hackathon quiet.", item_count: 6 },
].map((c) => ({ id: uid("c", c.n), slug: c.slug, title: c.title, description: c.description, item_count: c.item_count,
  created_at: `2026-0${c.n}-05T12:00:00Z`, updated_at: `2026-0${c.n}-20T16:30:00Z` }));

const stickers = [
  { n: 1, sticker: "lightning", x_pct: 12.5, y_pct: 18, rotation_deg: -8 },
  { n: 2, sticker: "coffee-cup", x_pct: 71, y_pct: 40.5, rotation_deg: 12 },
  { n: 3, sticker: "star", x_pct: 45, y_pct: 82, rotation_deg: 0 },
].map((s) => ({ id: uid("f", s.n), event_id: uid("e", 6), sticker: s.sticker, x_pct: s.x_pct, y_pct: s.y_pct,
  rotation_deg: s.rotation_deg, created_at: "2025-12-01T19:10:00Z" }));

const memMedia = (g) => ({ type: "media", id: g.id, title: g.event_title, caption: g.caption, date: g.event_date, thumb_url: g.thumb_url, event_id: g.event_id });
const memEvent = (e, cover) => ({ type: "event", id: e.id, title: e.title, caption: e.description, date: e.event_date, thumb_url: cover, event_id: e.id });
const memMoment = (m) => ({ type: "moment", id: m.id, title: m.title, caption: m.body, date: m.occurred_on, thumb_url: null, event_id: null });

// ---------- write one fixture per operation ----------
write("events-list", events);
write("events-create", { event: {
  id: uid("e", 10), slug: "nagpur-startup-weekend-hack", title: "Nagpur Startup Weekend Hack", event_date: "2026-05-30",
  event_end_date: "2026-05-31", location: "Nagpur", description: "Planned for the summer break: a pitch-heavy weekend near campus.",
  notes: null, created_at: "2026-05-02T10:15:00Z", updated_at: "2026-05-02T10:15:00Z" } });
write("events-update", { event: { ...events[7], notes: "Four merged PRs between us, counting the late one.", updated_at: "2026-03-16T11:05:30Z" } });
write("event-detail", { event: { ...events[5], media: ofEvent(6).slice(0, 8), stickers } });

write("media-presign", {
  media_id: uid("a", 201),
  key: `uploads/${uid("a", 201)}/original.jpg`,
  upload_url: `${BASE}/upload/${uid("a", 201)}?signature=mock-signature`,
  upload_method: "PUT",
  upload_headers: { "Content-Type": "image/jpeg" },
  expires_at: "2026-04-26T14:15:00Z",
});
const newMedia = { id: uid("a", 201), event_id: uid("e", 9), kind: "photo", mime: "image/jpeg", bytes: 3482113, width: 4032, height: 3024,
  duration_ms: null, caption: "Last-minute team photo before the finale demo", created_at: "2026-04-26T14:02:11Z" };
write("media-complete", { media: newMedia });
const sampleVideo = gallery.find((g) => g.kind === "video" && g.event_id === uid("e", 6));
write("media-url", {
  url: `${BASE}/media/${sampleVideo.id}/video.mp4?signature=mock-signature`,
  poster_url: `${BASE}/media/${sampleVideo.id}/poster.jpg?signature=mock-signature`,
  thumb_url: sampleVideo.thumb_url,
  url_expires_at: "2026-04-26T15:00:00Z",
  duration_ms: sampleVideo.duration_ms,
});
write("media-update", { media: { ...newMedia, caption: "Team photo, three minutes before the finale demo" } });
write("media-download", { url: `${BASE}/download/${newMedia.id}/original.jpg?signature=mock-signature`, expires_at: "2026-04-26T14:30:00Z" });
write("media-sweep", { scanned: 37, deleted: 3, keys: [
  `uploads/${uid("a", 190)}/original.jpg`, `uploads/${uid("a", 191)}/original.mp4`, `uploads/${uid("a", 192)}/poster.jpg`] });

write("memories-random", { items: [
  memMedia(ofEvent(1)[2]), memEvent(events[3], ofEvent(4)[0].thumb_url), memMoment(moments[1]), memMedia(ofEvent(7)[4]),
  memMedia(ofEvent(3)[1]), memMoment(moments[4]), memMedia(ofEvent(5)[6]) ] });
write("memories-on-this-day", { items: [ memMedia(ofEvent(6)[0]), memMoment(moments[2]), memMedia(ofEvent(6)[9]) ] });

write("auth-magic-link", { sent: true, message: "if that email is on the list, a link is on its way" });

write("members-list", { members });
write("members-create", { member: { id: uid("b", 5), email: "new.friend@example.com", display_name: "Rehan", role: "member", created_at: "2026-05-01T09:00:00Z" } });
write("members-update", { member: { ...members[1], display_name: "Shifa A." } });

const bengaluru = gallery.filter((g) => g.event_id === uid("e", 6));
write("search-result", { query: "bengaluru", events: [events[5]], media: bengaluru.slice(0, 3), moments: [moments[2]], total: 5 });
write("gallery-page", { items: gallery.slice(0, 12), next_cursor: "c_12", total: GALLERY_TOTAL, facets });
write("gallery-200", { items: gallery, next_cursor: null, total: GALLERY_TOTAL, facets });
write("timeline", { entries: [...events].sort((a, b) => (a.event_date < b.event_date ? -1 : 1)).map((e) => ({
  event_id: e.id, slug: e.slug, title: e.title, event_date: e.event_date, event_end_date: e.event_end_date, location: e.location,
  semester: semesterOf(e.event_date), media_count: gallery.filter((g) => g.event_id === e.id).length,
  cover_thumb_url: gallery.find((g) => g.event_id === e.id).thumb_url })) });

write("collections-list", { collections });
write("collections-create", { collection: { id: uid("c", 4), slug: "sticker-wall", title: "Sticker Wall", description: null, item_count: 0,
  created_at: "2026-05-03T18:00:00Z", updated_at: "2026-05-03T18:00:00Z" } });
write("collections-update", { collection: { ...collections[1], description: "Nervous, proud and delirious faces from every final presentation.", updated_at: "2026-05-04T08:20:00Z" } });
write("collections-add-item", { item: { collection_id: collections[0].id, media_id: ofEvent(6)[3].id, added_at: "2026-05-03T18:05:00Z" } });

write("stickers-create", { sticker: { id: uid("f", 4), event_id: uid("e", 9), sticker: "crown", x_pct: 60, y_pct: 25.5, rotation_deg: 15, created_at: "2026-04-27T20:00:00Z" } });

write("moments-list", { moments });
write("moments-create", { moment: { id: uid("d", 7), title: "Chai stall owner learned our names", body: "By the second morning he started brewing before we reached the counter.", occurred_on: "2026-04-26",
  created_at: "2026-04-27T06:30:00Z", updated_at: "2026-04-27T06:30:00Z" } });
write("moments-update", { moment: { ...moments[5], body: "Somebody said our photo folders looked like an archive of chaos, and by sunrise the name stuck.", updated_at: "2026-04-28T10:00:00Z" } });

console.log("fixtures written to", OUT);
