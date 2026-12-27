import { z } from "zod";
import { requireEventAccess } from "@/lib/auth/require-event-access";
import { allowInsightRequest, askEventInsights } from "@/lib/services/insights-service";
import { bodyOf, ok, route } from "@/lib/utils/api-response";
import { Problem } from "@/lib/utils/errors";

const insightsBody = z.object({
  question: z.string().trim().min(3, "Enter a short question about this event.").max(300, "Keep your question under 300 characters."),
});

/**
 * Answers a natural-language organiser question strictly from live database-computed stats.
 * The AI API key stays server-side only, and provider outages gracefully fall back to raw stats.
 */
export const POST = route<{ eventId: string }>(async (request, params) => {
  const { db, eventId, user } = await requireEventAccess(request, params.eventId);
  if (!allowInsightRequest(user.id)) {
    throw new Problem("LIMIT_REACHED", "You're asking too quickly. Wait a moment and try again.");
  }
  const { question } = await bodyOf(request, insightsBody);
  const result = await askEventInsights(db, eventId, question);
  return ok(result, result.aiUsed ? "Insight generated from live database statistics." : "Showing computed database statistics.");
});
