import { requireAuth } from "@/lib/auth/require-auth";
import { askAssistant, assistantReady } from "@/lib/services/assistant-service";
import { bodyOf, ok, route } from "@/lib/utils/api-response";
import { assistantInput } from "@/lib/validations/assistant";

export const maxDuration = 60;

export const GET = route(async (request) => {
  await requireAuth(request);
  return ok({ ready: assistantReady() });
});

export const POST = route(async (request) => {
  const caller = await requireAuth(request);
  return ok(await askAssistant(caller, await bodyOf(request, assistantInput)));
});
