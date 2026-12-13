import type { Metadata } from "next";
import { UploadScreen } from "@/components/upload/upload-screen";

export const metadata: Metadata = { title: "Upload · The Chaos Archive" };

const EVENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export default async function UploadPage({ searchParams }: { searchParams: Promise<{ event?: string | string[] }> }) {
  const { event } = await searchParams;
  const eventId = typeof event === "string" && EVENT_ID_PATTERN.test(event) ? event : undefined;
  return <UploadScreen key={eventId ?? "no-event"} eventId={eventId} />;
}
