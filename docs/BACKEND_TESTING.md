# Testing the backend

## Automatic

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
| `desk.test.mjs` | Manual and QR check-in, wrong event, 20 check-ins at once; stock, limits, 30 people at once for 10 items, repeated requests |
| `portal.test.mjs` | Participant accounts, registering, receipts, announcements, event information, and what each role is refused |
| `figures-staff.test.mjs` | Dashboard and report figures, dates in India, audit log, staff accounts |

Answers are checked against Person 1's `src/types/schemas.ts`, so a change that would break a screen fails here.

### Last result

26 December 2026: **94 of 94 passed**, with Postgres 17.6.1.011, Auth 2.180.0, PostgREST 13.0.5 and Storage 1.28.0. 43 of them are about the portal. The screens were also driven in Chromium against
the same servers: sign-in and out, every page as an admin, assigning and adding staff, and a check-in and an issue as staff.
The portal was driven the same way, from signing up to an approved payment and a scanned pass, at desktop and phone widths.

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
