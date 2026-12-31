import type { Metadata } from "next";
import { EventScreen } from "@/components/portal/Events";
import { findPublicEvent } from "@/lib/services/public-service";
import { formatClock, formatDays } from "@/lib/utils/format";
import { linkPreview } from "@/lib/utils/share";

type Props = PageProps<"/portal/events/[eventId]">;

/** At most this long, cut between words. */
const short = (text: string, most = 160) => (text.length <= most ? text : `${text.slice(0, most).replace(/\s+\S*$/, "")}…`);

/** The event's own name, day, place and poster, for whoever is sent the link. Only what a visitor may see: anything else is just "Event". */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = await findPublicEvent(decodeURIComponent((await params).eventId));
  if (!event) return { title: "Event" };
  const about = event.description.replace(/\s+/g, " ").trim();
  const description = `${formatDays(event.eventDate, event.endDate)}, ${formatClock(event.startTime)}. ${event.venue}.${about && ` ${short(about)}`}`;
  return { title: event.name, description, ...linkPreview({ title: event.name, description, url: `/portal/events/${event.id}`, image: event.bannerUrl }) };
}

export default async function Page({ params }: Props) {
  const { eventId } = await params;
  return <EventScreen key={eventId} eventId={decodeURIComponent(eventId)} />;
}
