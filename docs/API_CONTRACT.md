# API contract

Every endpoint in `src/app/api`. The shapes the screens rely on are defined once, in
[`src/types/schemas.ts`](../src/types/schemas.ts), and the tests check the real answers against them.

The participant portal's endpoints are in [PARTICIPANT_PORTAL_API.md](PARTICIPANT_PORTAL_API.md). Participant accounts get 403 from everything on this page.

## Rules for every endpoint

**Signing in.** Send the Supabase session, either as `Authorization: Bearer <access token>` or in the
cookies `@supabase/ssr` keeps. There is no login endpoint: the browser signs in with Supabase directly.

**Who may call.** *Staff* below means an admin, or an organiser assigned to that event (the role `STAFF`, shown on screen as *Organiser*). *Admin* means admins only.
The role is read from the database on every request, so a change applies at once.

**Answers**

```jsonc
{ "success": true, "data": …, "message": "Event saved." }          // lists asked for in pages add "pagination"
{ "success": false, "error": { "code": "OUT_OF_STOCK", "message": "Only 2 of T-shirt left." } }
```

`message` in an error is written for the organiser. `VALIDATION_ERROR` adds `fields: [{ path, message }]`.

| Status | Codes | When |
| --- | --- | --- |
| 400 | `BAD_REQUEST` | The body isn't JSON |
| 401 | `UNAUTHENTICATED` | No session, or it has ended |
| 403 | `FORBIDDEN` | Not an admin, or not assigned to this event (also when the event doesn't exist, for staff) |
| 404 | `NOT_FOUND` | No such event, participant, item or account |
| 409 | `DUPLICATE`, `OUT_OF_STOCK`, `LIMIT_REACHED` | Conflicts with what is recorded. `LIMIT_REACHED` is a full event or a person's limit |
| 422 | `VALIDATION_ERROR` | A value is wrong, or a rule forbids the change |
| 500 | `INTERNAL_ERROR` | Unexpected. The details are only in the server's log |
| 501 | `NOT_IMPLEMENTED` | Accounts can't be managed because the server has no service-role key |
| 503 | `SERVICE_UNAVAILABLE` | Supabase isn't configured or can't be reached |

**Names.** A participant's `id` in this API is their *registration*, which belongs to one event. Requests accept it
as `registrationId` or `participantId`.

## Session and events

| Endpoint | Who | Body → `data` |
| --- | --- | --- |
| `GET /api/session` | Signed in | → `SessionUser`: `id, name, email, role, assignedEventIds` |
| `GET /api/events` | Signed in | → `Event[]`, only assigned ones for staff |
| `POST /api/events` | Admin | `EventInput` → `Event`, 201 |
| `GET /api/events/[eventId]` | Staff | → `Event` |
| `PATCH /api/events/[eventId]` | Admin | Any part of `EventInput` → `Event` |

`EventInput`: `name`, `date` (`YYYY-MM-DD`), `startTime`, `endTime` (`HH:mm`), `venue`, `capacity`, and optionally `description`, `status`, `endDate`, `eveningFrom`.
`endDate` is the last day of an event of several days. `null`, or the same as `date`, makes it one day. `eveningFrom` (`HH:mm`, 14:00 if left out) is when its evening attendance begins.
A day or evening that has attendance can't be removed by changing the dates (422). Moving the event keeps its attendance, which belongs to "day 2" and not to a date.
`status` may be sent as `AUTO`, `DRAFT`, `UPCOMING`, `LIVE`, `COMPLETED` or `CANCELLED`. `ACTIVE` is accepted for `LIVE`. `AUTO`, which it is when left out, follows the date and times:
upcoming until the start on the first day, live until the end on the last, then completed. The others stay until they are changed. An `Event` always has the `status` of this moment,
never `AUTO`, and `autoStatus` says whether it follows the times.

There is no `DELETE`. Set the status to `CANCELLED`, so the records survive.

## Participants

| Endpoint | Who | Body → `data` |
| --- | --- | --- |
| `GET /api/events/[eventId]/participants` | Staff | → `Participant[]` |
| `POST /api/events/[eventId]/participants` | Admin | `ParticipantInput` → `Participant`, 201 |
| `GET …/participants/[registrationId]` | Staff | → `Participant` |
| `PATCH …/participants/[registrationId]` | Admin | Any part of `ParticipantInput`, and `registrationStatus` → `Participant` |
| `DELETE …/participants/[registrationId]` | Admin | → 204. Refused (422) once they have checked in or received goodies |
| `POST …/participants/import` | Admin | `{ participants: ParticipantInput[] }`, up to 5,000 → `ImportResult` |

`ParticipantInput`: `name` and `registrationNumber`, and optionally `email`, `phone`, `college`, `department`, `year`.
An empty value or `null` means none, and comes back as `""`.

Personal details belong to the person, so editing them changes every event that person is registered for.

**Query for the list**, all optional:

| Parameter | |
| --- | --- |
| `search` | Every word must appear in the name, code, registration number, email or phone |
| `attendance` | `PRESENT` or `ABSENT` |
| `registrationStatus` | `CONFIRMED` (default), `CANCELLED` or `ALL` |
| `page`, `pageSize` | From 1, and up to 200 (default 50). **Without either, the whole list comes back**, which is what the screens use |

```json
"pagination": { "page": 2, "pageSize": 50, "total": 320, "totalPages": 7 }
```

`teamName` is optional when adding or importing someone. In a CSV file its column is *team* or *team name*.

**Import.** Good rows are added even when others fail, in one transaction. Rows count from 1 in the list you sent.

```json
{ "total": 300, "imported": 297, "failed": 3, "skipped": [
  { "row": 5, "code": "VALIDATION_ERROR", "registrationNumber": "RA01", "reason": "email: Enter a valid email address." },
  { "row": 9, "code": "DUPLICATE", "registrationNumber": "RA02", "reason": "RA02 is already registered for this event." } ] }
```

## Attendance

| Endpoint | Who | Body → `data` |
| --- | --- | --- |
| `GET /api/events/[eventId]/attendance` | Staff | → `AttendanceRecord[]`, latest first, with `summary` beside `data` |
| `POST …/attendance/check-in` | Staff | `{ registrationId, session? }` → `CheckInResult`, recorded as `MANUAL` |
| `POST …/attendance/scan` | Staff | `{ token, session? }` (or `qrToken`) → `CheckInResult`, recorded as `QR` |

```jsonc
"summary": { "registered": 320, "present": 191, "pending": 129, "attendancePercentage": 60 }
```

These outcomes are ordinary at a door, so they come with **status 200**. Look at `outcome`, not the status:

```jsonc
{ "outcome": "CHECKED_IN", "session": { "day": 1, "slot": "MORNING" }, "participant": { … } }
{ "outcome": "ALREADY_CHECKED_IN", "session": { … }, "participant": { … } }   // the first record is unchanged
{ "outcome": "INVALID", "reason": "UNKNOWN_CODE" }           // or "WRONG_EVENT", or "EXPIRED_CODE" for an old one, such as a screenshot
```

**Sessions.** An event of one day has one attendance: `{ "day": 1, "slot": "MORNING" }`, whatever the time. A longer one has a `MORNING` and an `EVENING` on each day.
Without `session`, a check-in is for the one it is time for in India. A session the event doesn't have, or on a day that hasn't come, is 422. Someone is `ALREADY_CHECKED_IN` only for the same session.
On a participant, `attendance` is the first check-in and `checkIns` has all of them. *Present* in every figure means that a person came at least once.

**Codes.** What a pass holds changes every 20 seconds and works for 20 to 40, so scan it and send it at once. Organisers can't ask for one. See
[PARTICIPANT_PORTAL_SECURITY.md](PARTICIPANT_PORTAL_SECURITY.md#passes).

A registration ID that isn't in the event is 404. A cancelled registration is 422.

## Goodies and distribution

| Endpoint | Who | Body → `data` |
| --- | --- | --- |
| `GET /api/events/[eventId]/goodies` | Staff | → `Goodie[]` |
| `POST /api/events/[eventId]/goodies` | Admin | `GoodieInput` → `Goodie`, 201 |
| `PATCH …/goodies/[goodieId]` | Admin | Any part of `GoodieInput` except `initialStock` → `Goodie` |
| `POST …/goodies/[goodieId]/stock` | Admin | `{ quantity, reason? }` → `Goodie`. Negative takes stock away, for losses and miscounts |
| `POST …/goodies/issue` | Staff | `{ registrationId, goodieId, quantity, requestId? }` → `Distribution`, 201 |
| `POST …/goodies/scan` | Staff | `{ token, goodieId, requestId? }` → `{ outcome: "ISSUED", distribution, present }`, or `INVALID` with a `reason` as for attendance. Always one of the item. Limits and stock are refused as for `issue` |
| `GET …/distribution` | Staff | → `Distribution[]`, latest first. `…/distributions` is the same |

`GoodieInput`: `name` and `initialStock`, and optionally `description`, `maxPerParticipant` (1), `lowStockAt` (0), `staffCanIssue` (true).

**`requestId`** is a UUID made once for each deliberate issue and sent again on a retry. A repeat gives nothing more out and
returns the first result with status 200. Without it, a retry counts as a new issue, held back only by the person's limit.

## Dashboard, reports and administration

| Endpoint | Who | `data` |
| --- | --- | --- |
| `GET /api/dashboard/stats?eventId=` | Staff | `DashboardStats` for that event |
| `GET /api/dashboard/stats` | Signed in | Totals across every event the caller may open (below) |
| `GET /api/events/[eventId]/reports` | Staff | `Report`, and the extras below |
| `GET /api/staff` | Admin | `StaffMember[]` |
| `POST /api/staff` | Admin | `{ name, email, role, assignedEventIds, password? }` → `StaffMember`, 201 |
| `PATCH /api/staff/[staffId]` | Admin | The same → `StaffMember`. `assignedEventIds` is the complete list: events left out are unassigned |
| `GET /api/audit-logs?eventId&page&pageSize` | Admin | Log entries, latest first, in pages |

```json
{ "totalEvents": 4, "activeEvents": 1, "totalRegistrations": 732, "totalAttendance": 399, "attendancePercentage": 55,
  "totalGoodiesStock": 1540, "totalGoodiesDistributed": 812, "recentActivity": [ … ] }
```

**Report filters:** `date` (a day in India), `goodieId`, `attendance`. Attendance totals follow the event and date. Goodies issued and
`rows` follow every filter. Remaining inventory follows the goodie filter and is as of now. Beside `totals` and `rows` it has:

```json
{ "attendancePercentage": 60, "participantsWithGoodies": 180,
  "byGoodie": [ { "goodieId": "…", "name": "Pen", "issued": 160, "recipients": 120, "totalStock": 600, "remaining": 440 } ] }
```
