# Testing the backend

## Automatic

GitHub runs these tests, with the linter and the type check, on every pull request (`.github/workflows/checks.yml`). By hand:

You need Docker running. Nothing else has to be set up, and no Supabase account is used.

```bash
npm run test:backend
```

It starts Supabase's own Postgres, Auth and PostgREST servers in containers, applies the migrations as the `postgres` role, builds the site
against them, runs the tests over HTTP and removes everything. It takes about half a minute once the images are downloaded (about 900 MB, the first time).
It builds into `.next`, so stop `npm run dev` first, and run `npm run build` again before `npm start`.

The tests refuse to run against any address that isn't this computer.

| File in `tests/backend` | Covers |
| --- | --- |
| `access.test.mjs` | 401 on every endpoint; staff refused on every admin endpoint and in other events; cookies and tokens; row level security by calling Supabase directly; changing one's own role; the service-role key not in browser files |
| `events-participants.test.mjs` | Creating and editing, bad input, duplicates, import, search, pages, more than 1,000 rows, capacity |
| `desk.test.mjs` | Manual and QR check-in, wrong event, 20 check-ins at once; stock, limits, 30 people at once for 10 items, repeated requests; goodies by scanning a pass |
| `status.test.mjs` | Events that open and close by their times, to the second; statuses chosen by hand; registration dates |
| `posters.test.mjs` | Uploading, replacing and removing a poster, who may, and what is refused |
| `days-passes.test.mjs` | QR passes that change, expire and can't be made up; events of several days, morning and evening attendance |
| `portal.test.mjs` | What anyone can see, accounts and the script that makes them, registrations, receipts, announcements, event information, and what each role is refused |
| `accounts.test.mjs` | Admins making participants' accounts from a list: who may, matching, duplicates, passwords |
| `invitations.test.mjs` | Invitations: who may send, the real email and its link, duplicates, failures, retries, limits |
| `assistant.test.mjs` | The assistant: figures, lists of people, sent emails, who sees what, nothing personal sent, limits, failures. The AI service is played by the test, so real answers are not tested |
| `support.test.mjs` | Support tickets: forms, conversation, privacy, files, emails to a real mailbox, administration |
| `previews.test.mjs` | What WhatsApp and others show when a link is shared |
| `figures-staff.test.mjs` | Dashboard and report figures, dates in India, audit log, staff accounts |

Answers are checked against Person 1's `src/types/schemas.ts`, so a change that would break a screen fails here.

### Last result

27 December 2026: **162 of 162 passed**, with Postgres 17.6.1.011, Auth 2.180.0, PostgREST 13.0.5 and Storage 1.28.0. The portal was also driven in Chromium against
the same servers, at desktop and phone widths: browsing signed out, first login with a new password, a receipt sent, approved on the admin's screen, and the ticket's live code scanned by a camera, then refused once it was old.

**Size and slow connections.** 1,200 people import in about 0.6 seconds and 5,000 in under a second of database time. In Chromium, limited to 1.6 Mbit/s with 150 ms
of delay, a page is there in about 3 seconds on the first visit and 1 on the next; at 400 kbit/s with 400 ms, in about 10 on the first. Checked with the connection cut, the
answer to a check-in lost, and no answer at all: the page says so, nothing is sent later by itself, and trying again never records anyone twice.

**Not tested:** a hosted Supabase project, `supabase start`, and a physical phone. `supabase/config.toml` is for the Supabase CLI, which wasn't available here.

## By hand

```bash
node tests/backend/stack.mjs up
```

This leaves the servers running and prints the settings for `.env.local`. Then make an admin with `npm run user:create`, start `npm run dev`, and:

1. Sign in, create an event, add a participant and an item with a stock of 1.
2. Add a staff account with `npm run user:create`, and assign it to the event in Settings.
3. In a private window, sign in as staff. Only that event is there.
4. Check the participant in twice. The second time says they already are.
5. Issue the item twice. The second time is refused.
6. As staff, open `/api/staff` in the browser: 403. Signed out, open `/api/events`: 401.

```bash
node tests/backend/stack.mjs stop
```
