# Connecting the frontend

For Person 1 and Person 3. The backend answers in the shapes `src/lib/api` already expects, **so no screen needs changing**.
The [`FRONTEND_INTEGRATION.md`](../FRONTEND_INTEGRATION.md) in the root is Person 1's; where it says there is no backend yet, this page is newer.

## Set up a project (once)

1. Create a project at supabase.com. Participants sign up by themselves, so set up **Authentication** as described in
   [PARTICIPANT_PORTAL_IMPLEMENTATION.md](PARTICIPANT_PORTAL_IMPLEMENTATION.md#supabase-settings). Admin and staff accounts are still made by an admin.
2. Apply the migrations:
   ```bash
   npx supabase login
   ```
   ```bash
   npx supabase link --project-ref YOUR_PROJECT_REF
   ```
   ```bash
   npx supabase db push
   ```
   Or paste the files from `supabase/migrations` into the SQL editor, in order.
3. Copy `.env.example` to `.env.local` and fill it in, with `NEXT_PUBLIC_API_MODE=live`.
4. Make the first admin. It asks for a password:
   ```bash
   npm run user:create -- --email you@example.com --name "Your Name" --role ADMIN
   ```
5. For invented sample data, run `supabase/seed.sql` in the SQL editor. Not in the project for real events.
6. `npm run dev`, and sign in.

| Variable | Browser sees it | Meaning |
| --- | --- | --- |
| `NEXT_PUBLIC_API_MODE` | Yes | `live` to use this backend while developing. Production builds already do |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Project address |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Anon key. `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` works too |
| `SUPABASE_SERVICE_ROLE_KEY` | **Never** | Creating and changing accounts. Without it, only that part answers 501 |

## Using it

The screens go through `getApi()`. By hand it looks like this:

```ts
// Signing in is between the browser and Supabase. The session is kept in cookies and renews itself.
await supabase().auth.signInWithPassword({ email, password });

const get = (path) => fetch(path).then((r) => r.json());
const post = (path, body) => fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());

await get("/api/session");                                              // who is signed in, and their events
await get("/api/events");
await get(`/api/dashboard/stats?eventId=${eventId}`);
await post(`/api/events/${eventId}/attendance/check-in`, { registrationId });
await post(`/api/events/${eventId}/attendance/scan`, { qrToken });       // the scanned text, unchanged
await post(`/api/events/${eventId}/goodies/issue`, { registrationId, goodieId, quantity: 1, requestId: crypto.randomUUID() });
```

- A check-in answers 200 even when the pass is invalid or already used. Show `data.outcome`.
- After 401, go to the sign-in page. `src/proxy.ts` also sends signed-out people there before a page loads, except in demo mode.
- On a retry, send the same `requestId`.

Everything else is in [API_CONTRACT.md](API_CONTRACT.md).

## Person 1: what is left

1. **Staff passwords.** *Settings → Add staff member* has no password field, so the account is made but can't sign in. `POST` and `PATCH /api/staff` accept
   an optional `password` (8 or more characters): add a field and `password?: string` to `StaffInput`. Until then, run `npm run user:create` with the same email.
2. **Optional:** participants can now lack an email, phone or college, which arrive as `""`. Your forms still require them.
3. **Optional:** `department`, `year` and `registrationStatus` arrive on each participant, if you want to show them.

Your open questions, answered:

| Question | Answer |
| --- | --- |
| Envelope, shapes, proposed endpoints | Accepted as they are |
| Undoing a check-in | Not built. The brief says to preserve the original record |
| Deleting someone who received goodies | Refused, as in the demo. **Also refused once they have checked in**, which the demo allows |
| Goodies for someone not checked in | Allowed, as in the demo |
| Who writes `code` | The server, from the event's name: *Mock CTF Night* gives `MCN-001` |
| How participants get their pass | Those who register in the portal see it there. For others, print or send it from *Participants* |

## Person 3: CSV and reports

- Keep reading and checking the file in `src/lib/csv`. **There is one import, and it is `POST /api/events/[eventId]/participants/import`.** Send the parsed rows.
- Optional columns you can add to `ParticipantInput`: `department`, `year`.
- The server checks each row again and returns `total`, `imported`, `failed` and `skipped`, with the row number, code and reason. The dialog shows the registration number and reason today.
- A row counts as a duplicate when its registration number is already in the event, or when the same person (email and name) is. Two people sharing an email are fine.
- `GET /api/events/[eventId]/reports` gives one row for each participant, ready for a CSV, plus `byGoodie`. Staff may call it for their own events, though the page is hidden from them.
- Keep escaping formulas in exports. The server stores names as typed.
