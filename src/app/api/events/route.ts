import { requireAdmin } from "@/lib/auth/require-admin";
import { requireAuth } from "@/lib/auth/require-auth";
import { createEvent, listEvents } from "@/lib/services/event-service";
import { bodyOf, created, ok, route } from "@/lib/utils/api-response";
import { eventCreate } from "@/lib/validations/events";

export const GET = route(async (request) => ok(await listEvents((await requireAuth(request)).db)));

export const POST = route(async (request) => {
  const { db } = await requireAdmin(request);
  return created(await createEvent(db, await bodyOf(request, eventCreate)), "Event created.");
});
