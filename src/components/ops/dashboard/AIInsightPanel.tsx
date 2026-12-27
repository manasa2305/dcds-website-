"use client";

import { LoaderCircle, Sparkles } from "lucide-react";
import { useState } from "react";
import { getApi, messageOf } from "@/lib/api";
import { formatTime } from "@/lib/utils/format";
import type { EventInsightResponse } from "@/types";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";

const SUGGESTED_QUESTIONS = [
  "How many people have checked in so far?",
  "What percentage of registered attendees are no-shows?",
  "What time did check-ins peak?",
  "How many spots are left?",
];

/**
 * Natural-language event insights grounded strictly in live database-computed stats.
 * Displays the AI explanation separately from the authoritative numeric figures,
 * and shows a clear fallback notice if the AI provider is unavailable or unconfigured.
 */
export function AIInsightPanel({ eventId }: { eventId: string }) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EventInsightResponse | null>(null);

  const ask = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();
    if (trimmed.length < 3 || loading) return;
    setQuestion(trimmed);
    setLoading(true);
    setError(null);
    try {
      const api = await getApi();
      const response = await api.askEventInsights(eventId, trimmed);
      setResult(response);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card
      title="AI Event Insights"
      action={
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted">
          <Sparkles size={14} aria-hidden />
          Grounded in live database stats
        </span>
      }
    >
      <div className="flex flex-wrap gap-2">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={loading}
            onClick={() => void ask(q)}
            className="rounded-full border border-line bg-wash px-3 py-1.5 text-xs font-medium text-obsidian transition-colors hover:border-obsidian hover:bg-white disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      <form
        className="mt-4 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
      >
        <label htmlFor="insight-question" className="sr-only">Ask a question about this event</label>
        <input
          id="insight-question"
          type="text"
          className="field flex-1"
          placeholder="Ask about check-ins, no-shows, peak time, or remaining spots…"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={300}
        />
        <Button type="submit" disabled={question.trim().length < 3 || loading} pending={loading && "Thinking"}>
          Ask
        </Button>
      </form>

      {loading && (
        <div role="status" className="mt-4 flex items-center gap-2 rounded-field border border-line bg-wash px-4 py-3 text-sm text-muted">
          <LoaderCircle size={16} className="animate-spin" aria-hidden />
          <span>Pulling live database figures and preparing answer…</span>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 rounded-field border border-obsidian bg-wash px-4 py-3 text-sm font-medium">
          {error}
        </p>
      )}

      {result && !loading && (
        <div className="mt-4 space-y-4">
          <div className="rounded-field border border-line bg-wash p-4">
            <p className="text-base leading-relaxed font-medium text-obsidian">{result.answer}</p>
            <p className="mt-2 text-xs text-muted">
              {result.aiUsed
                ? "Summarised by server-side AI strictly from the computed database values below."
                : `Fallback summary (${result.fallbackReason ?? "computed directly from database records"}).`}
            </p>
          </div>

          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-field border border-line bg-white p-3">
              <dt className="text-xs text-muted">Checked in</dt>
              <dd className="figure mt-1 text-xl">{result.stats.checkedInCount} / {result.stats.registeredCount}</dd>
            </div>
            <div className="rounded-field border border-line bg-white p-3">
              <dt className="text-xs text-muted">Not checked in</dt>
              <dd className="figure mt-1 text-xl">{result.stats.noShowPercentage}%</dd>
            </div>
            <div className="rounded-field border border-line bg-white p-3">
              <dt className="text-xs text-muted">Spots left</dt>
              <dd className="figure mt-1 text-xl">{result.stats.remainingSpots}</dd>
            </div>
            <div className="rounded-field border border-line bg-white p-3">
              <dt className="text-xs text-muted">Peak 15-min window</dt>
              <dd className="figure mt-1 text-base">
                {result.stats.peakCheckInPeriod
                  ? `${formatTime(result.stats.peakCheckInPeriod.start)} (${result.stats.peakCheckInPeriod.count})`
                  : "None yet"}
              </dd>
            </div>
          </dl>
        </div>
      )}
    </Card>
  );
}
