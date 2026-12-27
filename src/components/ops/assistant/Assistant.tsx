"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowUp, MessageCircleQuestion } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { isMock, messageOf } from "@/lib/api";
import { request } from "@/lib/api/http";
import { useCurrentEvent } from "@/lib/hooks/useCurrentEvent";
import { can } from "@/lib/permissions";
import type { SessionUser } from "@/types";
import { assistantAnswerSchema, assistantSetupSchema, CHAT_MEMORY, QUESTION_MAX, type ChatMessage } from "@/types/assistant";
import { Button, IconButton } from "../ui/Button";
import { FormError } from "../ui/Input";
import { Modal } from "../ui/Modal";

const path = "/api/ops/assistant";
type Said = ChatMessage & { sources?: string[] };

const suggestions = (admin: boolean) => [
  "How many people are registered, and how many came?",
  "Which department has the most registrations?",
  "How many goodies are left?",
  ...(admin ? ["How much money has been approved, and how much is waiting?"] : ["How many support tickets are open?"]),
];

function Answer({ text, sources }: Said) {
  return (
    <div className="border-l-2 border-obsidian pl-4">
      <p className="whitespace-pre-line [overflow-wrap:anywhere]">{text}</p>
      {sources && sources.length > 0 && <p className="mt-1.5 text-sm text-muted">Counted just now from: {sources.join(", ")}</p>}
    </div>
  );
}

function Chat({ user, said, ask, pending, error, onClose, onClear }: { user: SessionUser; said: Said[]; ask: (question: string) => void; pending: boolean; error: unknown; onClose: () => void; onClear: () => void }) {
  const setup = useQuery({ queryKey: ["ops-portal", "assistant"], queryFn: () => request("GET", path, assistantSetupSchema), staleTime: 60_000 });
  const { event } = useCurrentEvent();
  const [draft, setDraft] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => end.current?.scrollIntoView({ block: "end" }), [said.length, pending, error]);

  const ready = setup.data?.ready ?? false;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const question = draft.trim();
    if (!question || pending || !ready) return;
    setDraft("");
    ask(question);
  };
  return (
    <Modal title="Ask about your events" side onClose={onClose}>
      <div className="flex min-h-full flex-col">
        <div className="flex-1 space-y-5" role="log" aria-label="Conversation">
          {!said.length && (
            <>
              <p className="text-muted">Ask for a total in your own words. It is counted from the live records {can(user, "events:manage") ? "of every event" : "of the events you're assigned to"}, and nothing can be changed from here.</p>
              <p className="text-muted">Google&apos;s AI words the answers. Don&apos;t type names or other personal details: Google may use questions to improve its products.</p>
              {setup.data && !ready && <FormError>The assistant isn&apos;t set up yet. The server needs GEMINI_API_KEY.</FormError>}
              {setup.error && <FormError>{messageOf(setup.error)}</FormError>}
              {ready && (
                <ul className="space-y-2">
                  {suggestions(can(user, "payments:review")).map((question) => (
                    <li key={question}><button type="button" onClick={() => ask(question)} className="min-h-11 w-full rounded-field bg-studio px-4 py-2.5 text-left transition-colors hover:bg-wash">{question}</button></li>
                  ))}
                </ul>
              )}
            </>
          )}
          {said.map((message, i) => (message.role === "user"
            ? <p key={i} className="ml-auto w-fit max-w-[85%] rounded-card bg-obsidian px-4 py-2.5 whitespace-pre-line text-white [overflow-wrap:anywhere]"><span className="sr-only">You: </span>{message.text}</p>
            : <Answer key={i} {...message} />))}
          {pending && <p role="status" className="animate-pulse text-muted">Counting</p>}
          {error ? <FormError>{messageOf(error)}</FormError> : null}
        </div>
        <form onSubmit={submit} className="sticky -bottom-6 -mx-6 mt-6 -mb-6 border-t border-line bg-white px-6 pt-4 pb-5">
          <div className="flex items-end gap-2">
            <textarea
              aria-label="Your question" placeholder="How many people came today?" rows={2} maxLength={QUESTION_MAX} value={draft} autoFocus
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e); }}
              className="field resize-none"
            />
            <IconButton label="Ask" type="submit" disabled={!draft.trim() || pending || !ready} className="bg-obsidian text-white hover:bg-carbon disabled:opacity-40"><ArrowUp size={20} /></IconButton>
          </div>
          <div className="mt-2 flex items-center justify-between gap-3 text-sm text-muted">
            <p className="min-w-0 truncate">{event ? `Selected event: ${event.name}` : "No event selected"}</p>
            {said.length > 0 && <Button size="sm" variant="quiet" onClick={onClear} disabled={pending}>Start again</Button>}
          </div>
        </form>
      </div>
    </Modal>
  );
}

/** The conversation lasts while the site is open, across its pages. It is stored nowhere. */
export function Assistant({ user }: { user: SessionUser }) {
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState<Said[]>([]);
  const { event } = useCurrentEvent();
  const send = useMutation({
    retry: false,
    mutationFn: (messages: Said[]) => {
      // From a question on, so the part that goes along makes sense.
      const recent = messages.slice(-(CHAT_MEMORY - 1));
      return request("POST", path, assistantAnswerSchema, { messages: recent.map(({ role, text }) => ({ role, text })), eventId: event?.id ?? null });
    },
    onSuccess: (answer) => setSaid((all) => [...all, { role: "assistant", ...answer }]),
  });
  const ask = (question: string) => {
    // One that failed stays on screen, but isn't sent again with the next.
    const next: Said[] = [...said.filter((message, i) => message.role === "assistant" || said[i + 1]?.role === "assistant"), { role: "user", text: question }];
    setSaid(next);
    send.mutate(next);
  };
  // Invented figures would need invented answers.
  if (isMock) return null;
  return (
    <>
      <button type="button" aria-label="Ask about your events" onClick={() => setOpen(true)} className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full bg-obsidian px-3 font-medium text-white transition-colors hover:bg-carbon max-md:ml-auto">
        <MessageCircleQuestion size={20} aria-hidden /><span className="max-sm:hidden">Ask</span>
      </button>
      {open && <Chat user={user} said={said} ask={ask} pending={send.isPending} error={send.error} onClose={() => setOpen(false)} onClear={() => { setSaid([]); send.reset(); }} />}
    </>
  );
}
