# Assistant

**Ask**, at the top of every page in EventOps, answers admins' and organisers' questions about figures: "How many second-years came to the CTF?" The database counts. The AI model, Claude from Anthropic, only chooses what to look up and words the answer.

## Set it up

1. **Database.** Apply `20270101000100_assistant_limits.sql` before deploying the code. It adds one table and one function.
2. **Key.** Make an account at [platform.claude.com](https://platform.claude.com), add credit, set a monthly spending limit, and create an API key.
3. **Vercel.** Add it as `ANTHROPIC_API_KEY`, as a secret, for Production, and redeploy. Never paste it into a chat or a commit, or give it a name that starts with `NEXT_PUBLIC_`.

Without a key the rest of the site works as before, and the assistant says that it isn't set up.

## What it can count

| Subject | Figures | Who |
| --- | --- | --- |
| Events | Dates, status, capacity, registered, attended, places left | Admins, organisers |
| Participants | Registrations and different people, by event, college, department, year, status, attendance, day | Admins, organisers |
| Attendance | Each session, hour and method | Admins, organisers |
| Goodies | Stock, handed out, left, how many people received each | Admins, organisers |
| Support | Tickets by status, category and priority | Admins, and organisers for the tickets they handle |
| Payments | People and rupees approved, waiting, rejected | Admins |
| Accounts | Without an account, not logged in, active, invitations | Admins |

Under each answer it says what was counted. An answer without that line wasn't looked up. The model can still misread a question, so check a figure that matters against *Reports*.

## Safety

- **It can't change anything.** It has no way to edit, send, approve or delete.
- **It sees what the person asking may see.** Every lookup uses their own session, under the same database rules as the pages. An organiser gets their own events only.
- **Participants' names, emails and phone numbers aren't sent to Anthropic** by the lookups. Counts are, with the names of events, colleges, departments, items and support categories. What an organiser types is sent as typed, so don't type personal details.
- **Conversations aren't stored in EventOps.** They are gone when the page is reloaded. Anthropic keeps requests to this model for 30 days.
- **Limits:** 15 questions in 5 minutes and 100 a day for one person, 500 a day for everyone. `assistant_questions` holds only who asked and when, for two days.

## API

| Method | Path | What |
| --- | --- | --- |
| `GET` | `/api/ops/assistant` | `{ ready }` |
| `POST` | `/api/ops/assistant` | `{ messages: [{ role, text }], eventId? }`, up to 12, the question last. Answers `{ text, sources }` |

The model and its instructions are in `src/lib/services/assistant-service.ts`, and the lookups in `assistant-figures.ts`. To let it count something new, add a lookup there that returns counts only.
