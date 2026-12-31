import "server-only";
import { z } from "zod";
import { publicClient } from "@/lib/supabase/server";
import { camel } from "@/lib/utils/case";
import { Problem } from "@/lib/utils/errors";
import * as p from "@/types/portal";
import { call } from "./database";
import { shape, timesOf, withState } from "./portal-service";

/**
 * What anyone can see without an account. It is always read as a visitor, whoever is asking, so
 * nothing that depends on a person can end up in it. The database decides what is public.
 */
type Content = Record<"milestones" | "schedule" | "rules" | "resources" | "announcements", unknown[]>;

const eventsOf = async (id?: string) => (await call<unknown[]>(publicClient(), "public_events", { p_event_id: id ?? null })).map((row) => p.publicEventSchema.parse(timesOf(camel(row))));
const contentOf = (id?: string) => call<Content | null>(publicClient(), "public_event_content", { p_event_id: id ?? null });

export async function listPublicEvents(): Promise<p.PublicEvents> {
  const [events, general] = await Promise.all([eventsOf(), contentOf()]);
  return { events, announcements: shape(p.publicAnnouncementSchema, general?.announcements ?? []).slice(0, 5) };
}

/** Just the event, for the preview of a link. Nothing there is a problem worth failing a page for. */
export async function findPublicEvent(id: string): Promise<p.PublicEvent | undefined> {
  if (!z.guid().safeParse(id).success) return undefined;
  try {
    return (await eventsOf(id))[0];
  } catch (error) {
    if (!(error instanceof Problem)) console.error("Reading an event for its link preview failed:", error);
    return undefined;
  }
}

export async function getPublicEvent(eventId: string): Promise<p.PublicEventPage> {
  const [[event], content] = await Promise.all([eventsOf(eventId), contentOf(eventId)]);
  if (!event || !content) throw new Problem("NOT_FOUND", "This event isn't available.");
  return {
    event,
    milestones: shape(p.contentSchemas.milestones, content.milestones).map(withState),
    schedule: shape(p.scheduleEntrySchema, content.schedule),
    rules: shape(p.ruleSchema, content.rules),
    resources: shape(p.resourceSchema, content.resources),
    announcements: shape(p.publicAnnouncementSchema, content.announcements),
  };
}
