# Assistant

**Ask**, at the top of every page in EventOps, answers admins' and organisers' questions about their events: "How many second-years came to the CTF?", "Who hasn't been sent an invitation email?" The database counts and finds people. The AI model, Google Gemini, only chooses what to look up and words the answer.

## Set it up

1. **Database.** Apply `20270101000100_assistant_limits.sql` before deploying the code. It adds one table and one function.
2. **Key.** Sign in at [aistudio.google.com/apikey](https://aistudio.google.com/apikey) and create an API key. It is free while its Google project has no billing, so don't set billing up, and don't use a project that already has it.
3. **Vercel.** Add it as `GEMINI_API_KEY`, as a secret, for Production, and redeploy. Never paste it into a chat or a commit, or give it a name that starts with `NEXT_PUBLIC_`.

Without a key the rest of the site works as before, and the assistant says that it isn't set up.

## What free means

- **Google limits free use** by the minute and by the day, for each model and project. It doesn't publish the numbers: see yours in [AI Studio](https://aistudio.google.com/rate-limit). A question takes two requests or more.
- `gemini-3.5-flash-lite` answers first. When it has run out, or Google has retired it, `gemini-4-hydrogen` answers. When both have run out the assistant says so, and the rest of the site isn't affected. The daily limit starts again at midnight Pacific time, 12:30 or 1:30 pm in India.
- **Google may use what is sent to improve its products, and people there may read it.** Its terms ask that nothing confidential or personal is sent for free. That covers totals too, payments included. With billing on, Google doesn't use it this way, but then each question costs money.

## What it can answer

| Subject | Figures | Who |
| --- | --- | --- |
| Events | Dates, status, capacity, registered, attended, places left | Admins, organisers |
| Participants | Registrations and different people, by event, college, department, year, status, attendance, day | Admins, organisers |
| Attendance | Each session, hour and method | Admins, organisers |
| Goodies | Stock, handed out, left, how many people received each | Admins, organisers |
| Support | Tickets by status, category and priority | Admins, and organisers for the tickets they handle |
| Lists of people | Names with email, phone, college, department, year, attendance, goodies, form answers, by any of these. Also one person | Admins, organisers |
| Event details | Description, fee, dates, schedule, milestones, rules, resources, published announcements | Admins, organisers |
| Support tickets | A list with subjects and who wrote | Admins, and organisers for the tickets they handle |
| Payments | People and rupees approved, waiting, rejected | Admins |
| Accounts | Without an account, not logged in, active, invitations | Admins |
| Emails | Who was sent an invitation, who wasn't, and which failed and why. It doesn't cover support emails, or emails sent from somebody's own mailbox | Admins |
| Organisers | Names, emails, roles and assigned events | Admins |

Under each answer it says where it looked. An answer without that line wasn't looked up. The model can still misread a question, so check a figure that matters against *Reports*.

## Safety

- **It can't change anything.** It has no way to edit, send, approve or delete.
- **It sees what the person asking may see.** Every lookup uses their own session, under the same database rules as the pages. An organiser gets their own events only.
- **Participants' names, emails and phone numbers aren't sent to Google** by the lookups. A list goes from the database straight to the screen, and the model is only told how many rows it has. Counts and what is written about an event are sent, with the names of events, colleges, departments, items and support categories. What an organiser types is sent as typed, so look a person up by participant ID instead of by name. Announcements that only organisers may read, and drafts, aren't sent.
- **Conversations aren't stored in EventOps.** They are gone when the page is reloaded. Requests ask Google not to keep them for later turns, which doesn't change its terms above.
- **Limits:** 15 questions in 5 minutes and 100 a day for one person, 500 a day for everyone. `assistant_questions` holds only who asked and when, for two days.

## API

| Method | Path | What |
| --- | --- | --- |
| `GET` | `/api/ops/assistant` | `{ ready }` |
| `POST` | `/api/ops/assistant` | `{ messages: [{ role, text }], eventId? }`, up to 12, the question last. Answers `{ text, sources, lists: [{ title, columns, rows }] }` |

The models and their instructions are in `src/lib/services/assistant-service.ts`, and the lookups in `assistant-figures.ts`. To let it count something new, add a lookup there that returns counts only. Lists with people's details are in `assistant-lists.ts`: they go to `show()`, never into what a lookup returns.
