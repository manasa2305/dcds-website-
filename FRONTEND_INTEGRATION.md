# Frontend integration

For Person 2 (backend) and Person 3 (CSV, reports, QA). Everything here describes the code on
`feature/eventops-frontend`.

- [Where things stand](#where-things-stand)
- [Running it](#running-it)
- [Rules for every response](#rules-for-every-response)
- [Agreed endpoints](#agreed-endpoints)
- [Proposed endpoints](#proposed-endpoints)
- [Sign-in](#sign-in)
- [Rules the backend must enforce](#rules-the-backend-must-enforce)
- [Person 3: CSV and reports](#person-3-csv-and-reports)
- [Decisions needed](#decisions-needed)
- [Files and ownership](#files-and-ownership)

## Where things stand

Every screen is built and works against a **mock adapter in the browser**. There is no backend in this
repository yet, so **nothing is saved anywhere**: a reload starts again.

| Works on its own | Works in demo, needs the backend to be real |
| --- | --- |
| Layout, navigation, event switching | Sign-in and roles |
| Search, sorting, filters, pages | Creating and editing events, participants, goodies, staff |
| Form checks | Manual check-in and QR check-in |
| Reading a QR code with the camera | Issuing goodies, stock, limits |
| Drawing and downloading a QR pass | Statistics, charts, recent activity |
| Reading a CSV, writing CSV downloads | Storing an imported list, report figures |

Not built: notifications (the bell says so), sending passes to participants, undoing a check-in.

## Running it

```bash
npm install
npm run dev
```

Checks: `npm run typecheck`, `npm run lint`, `npm run build`.

| Variable | Needed | Meaning |
| --- | --- | --- |
| `NEXT_PUBLIC_API_MODE` | no | `mock` or `live`. Empty means mock in development and **live in production builds**, so invented people can't be deployed by accident. For a demo deployment, set it to `mock`. |
| `NEXT_PUBLIC_API_BASE_URL` | no | Only if the API is on another origin |
| `NEXT_PUBLIC_SUPABASE_URL` | live | Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | live | Publishable (anon) key |

They are read at build time. The service-role key belongs only in Person 2's server code, never in a `NEXT_PUBLIC_` variable.

The camera works on `https://` and on `http://localhost`, but not on `http://` with an IP address. To try a phone during development, use a deployment preview.

## Rules for every response

Shapes are defined once in [`src/types/schemas.ts`](src/types/schemas.ts) with Zod. Live responses are checked against them: a mismatch shows an error on the page and names the exact field in the browser console. The server can import the same file.

```jsonc
{ "data": ... }                                              // success
{ "error": { "code": "OUT_OF_STOCK", "message": "Only 2 left." } }   // failure, with a 4xx or 5xx status
```

`message` is shown to the organiser as it is, so write it for them. Codes: `UNAUTHENTICATED` (401, sends them to sign in), `FORBIDDEN` (403), `NOT_FOUND` (404), `DUPLICATE`, `OUT_OF_STOCK`, `LIMIT_REACHED` (409), `VALIDATION` (422).

- Field names are camelCase.
- Instants are ISO 8601 with an offset or `Z`. Event `date` is `YYYY-MM-DD` and times are `HH:mm`, both in India. All times are shown in India.
- Lists come back whole, because the page searches and sorts them on the device, which keeps the desk fast on poor Wi-Fi. That suits hundreds or a few thousand people per event. **Supabase returns at most 1,000 rows by default**, so page through on the server.

## Agreed endpoints

From the project brief. `[id]` is the event.

| Endpoint | Body | `data` |
| --- | --- | --- |
| `GET /api/events` | | `Event[]`, only assigned ones for staff |
| `POST /api/events` | `EventInput` | `Event` |
| `GET /api/events/[id]` | | `Event` |
| `GET /api/events/[id]/participants` | | `Participant[]` |
| `POST /api/events/[id]/participants` | `ParticipantInput` | `Participant` |
| `GET /api/events/[id]/attendance` | | `AttendanceRecord[]`, latest first |
| `POST /api/events/[id]/attendance/check-in` | `{ participantId }` | `CheckInResult`, stored as `MANUAL` |
| `POST /api/events/[id]/attendance/scan` | `{ token }` | `CheckInResult`, stored as `QR` |
| `GET /api/events/[id]/goodies` | | `Goodie[]` |
| `POST /api/events/[id]/goodies` | `GoodieInput` | `Goodie` |
| `POST /api/events/[id]/goodies/scan` | `{ token, goodieId, requestId }` | `GoodieScanResult`: one of the item for whoever holds the pass |
| `POST /api/events/[id]/goodies/issue` | `{ participantId, goodieId, quantity, requestId }` | `Distribution` |
| `GET /api/events/[id]/reports?date&goodieId&attendance` | | `Report` |
| `GET /api/dashboard/stats?eventId=` | | `DashboardStats` |

The brief lists the paths only. The shapes, and the `eventId` parameter on the last one, are my suggestion.

**`Event`**
```json
{ "id": "…", "name": "…", "description": "", "date": "2027-01-20", "startTime": "09:00", "endTime": "18:00",
  "venue": "…", "capacity": 350, "status": "DRAFT | UPCOMING | LIVE | COMPLETED | CANCELLED", "autoStatus": true,
  "registeredCount": 320, "presentCount": 191 }
```
**`Participant`** (`attendance` is `null` until they are checked in)
```json
{ "id": "…", "eventId": "…", "code": "CTF-001", "name": "…", "registrationNumber": "…", "email": "…",
  "phone": "…", "college": "…", "qrToken": "…",
  "attendance": { "checkedInAt": "2027-01-20T09:12:00+05:30", "method": "MANUAL | QR", "checkedInBy": "organiser's name" } }
```
**`CheckInResult`**, always with status 200, because these are ordinary answers at a door:
```jsonc
{ "outcome": "CHECKED_IN", "participant": { … } }
{ "outcome": "ALREADY_CHECKED_IN", "participant": { … } }        // with the first check-in, unchanged
{ "outcome": "INVALID", "reason": "UNKNOWN_CODE | WRONG_EVENT" }
```
**`Goodie`**
```json
{ "id": "…", "eventId": "…", "name": "T-shirt", "description": "", "initialStock": 200, "totalStock": 260,
  "distributed": 186, "remaining": 74, "maxPerParticipant": 1, "lowStockAt": 30, "staffCanIssue": true }
```
`totalStock` is everything ever received and is shown as "Current stock". `remaining` is `totalStock - distributed`. Please don't use "current stock" for what is left: the two are easy to mix up.

`AttendanceRecord`, `Distribution`, `DashboardStats` and `Report` are in `schemas.ts`. In a report, attendance totals follow the event and date; goodies issued and `rows` follow every filter; remaining inventory follows the goodie filter and is as of now.

## Proposed endpoints

The screens need these, but the brief doesn't list them. **None is settled until Person 2 agrees.** They are kept apart in [`src/lib/api/endpoints.ts`](src/lib/api/endpoints.ts), so a change is one line. Until one exists, the page says the server doesn't support it.

| Endpoint | For | Body → `data` |
| --- | --- | --- |
| `GET /api/session` | Who is signed in. **Every page needs it** | → `SessionUser` |
| `PATCH /api/events/[id]` | Edit event | `EventInput` → `Event` |
| `PATCH /api/events/[id]/participants/[participantId]` | Edit participant | `ParticipantInput` → `Participant` |
| `DELETE /api/events/[id]/participants/[participantId]` | Delete participant | 204 |
| `POST /api/events/[id]/participants/import` | CSV import | `{ participants: ParticipantInput[] }` → `ImportResult` |
| `PATCH /api/events/[id]/goodies/[goodieId]` | Edit item | `GoodieUpdate` → `Goodie` |
| `POST /api/events/[id]/goodies/[goodieId]/stock` | Add stock | `{ quantity }` → `Goodie` |
| `GET /api/events/[id]/distributions` | History, and what a person already has. **Issuing goodies needs it** | → `Distribution[]`, latest first |
| `GET`, `POST /api/staff`, `PATCH /api/staff/[staffId]` | Staff and their events | `StaffInput` → `StaffMember` |

## Sign-in

The page signs in with Supabase email and password. `@supabase/ssr` keeps the session in cookies, and each API request also carries `Authorization: Bearer <access token>`. Use whichever suits the server. The role comes from `GET /api/session`.

Pages are guarded in the browser only. Person 2 may want to add a `proxy.ts` that turns signed-out people away earlier.

## Rules the backend must enforce

What the frontend hides or disables is a convenience, not security.

1. Check the role and the event assignment on every request.
2. One check-in per participant, even if two desks press at once: a unique constraint, not a read followed by a write.
3. Never let stock go below zero or a person exceed `maxPerParticipant`, in one transaction.
4. Only admins may issue an item whose `staffCanIssue` is false.
5. The same `requestId` must issue once and return the first result. The frontend sends it again after a lost connection.
6. `qrToken` must be random and unguessable. The QR code holds only this text. Don't use the ID or registration number.
7. `checkedInBy` and `issuedBy` come from the session, never from the request.
8. Registration numbers are unique within an event, without regard to case.

The mock adapter (`src/lib/api/mock/adapter.ts`) follows these rules and can serve as a readable example, though it doesn't have to deal with two requests at once.

## Person 3: CSV and reports

Working versions are in place so the buttons aren't dead. They are yours to change:

| File | Keep | Change freely |
| --- | --- | --- |
| `src/lib/csv/participants.ts` | `parseParticipants(file)` returning `{ rows, problems }` | Column names, checks, limits |
| `src/lib/csv/export.ts` | The function names | Columns, formats |

Exports escape cells that a spreadsheet would run as a formula. Please keep that: names come from strangers. The import checks each row and shows what is wrong before anything is sent; the server checks again and returns what it skipped.

## Decisions needed

1. Person 2: are the envelope, the shapes and the proposed endpoints acceptable?
2. Undoing a mistaken check-in: there is no endpoint and no button. Should admins have one?
3. Deleting someone who has received goodies: the demo refuses, to keep the stock count right. Agreed?
4. Goodies for someone not checked in: the page warns but allows it. Should it be refused?
5. Who writes `code`, such as `CTF-001`? The frontend expects the server to.
6. How do participants get their pass? An organiser can download one at a time.

## Files and ownership

| Owner | Files |
| --- | --- |
| Person 1 | `src/app/(ops)/**`, `src/components/ops/**`, `src/lib/hooks/**`, `src/lib/api/**`, `src/lib/utils/**`, `src/lib/mark.ts`, `src/lib/permissions.ts`, `src/lib/validation.ts`, `DESIGN_SYSTEM.md`, this file |
| Person 2 | `src/app/api/**` and server code (nothing there yet), environment values |
| Person 3 | `src/lib/csv/**` |
| Shared, change together | `src/types/**`, `src/lib/supabase/client.ts`, `package.json`, `next.config.ts` |

**The public website** isn't in this repository. When it arrives, put it in a sibling group such as `src/app/(site)/` with its own root layout, and take over `/` from `src/app/(portal)/page.tsx`. `(ops)` has its own `<html>`, fonts and CSS, so neither can affect the other.

**Dependencies** beyond the agreed stack: `@tanstack/react-query` (caching, refetching, and keeping each event's data under its own key), `@supabase/ssr` (session cookies) and `react-is` (needed by Recharts). TypeScript is on 6.0, not the website's 7, because the ESLint tools don't support 7 yet; ESLint is on 9 for the Next.js config's plugins. `@zxing/library` asks for Node 24, but only for its own tooling: it runs in the browser and builds on Node 22.
