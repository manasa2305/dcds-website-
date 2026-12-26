# Participant portal API

The [rules for every endpoint](API_CONTRACT.md#rules-for-every-endpoint) apply: the same envelope, sign-in and error codes. Answers are defined in
[`src/types/portal.ts`](../src/types/portal.ts) and requests in [`src/lib/validations/portal.ts`](../src/lib/validations/portal.ts). The pages and the server share both.

## For participants

All need a participant account, except signing up. Admins and staff get 403.

**No endpoint takes a participant or registration ID.** The server uses the caller's own registration for the event in the address.

| | `/api/portal` | |
| --- | --- | --- |
| `POST` | `/signup` | `{ name, email, phone, college, department, year, studentNumber?, password, confirmPassword }`. Gives `{ confirmEmail }`. Anything else sent, such as a role, is ignored |
| `GET` `PATCH` | `/me` | Profile. The email can't be changed here |
| `GET` | `/dashboard` | My events, latest announcements, dates coming up |
| `GET` | `/events`, `/events/[eventId]` | Published events. Others are 404 |
| `POST` | `/events/[eventId]/register` | `{ name, phone, college, department, year, studentNumber?, teamName?, teamMembers?: [{ name, email? }], answers?: { key: text } }` |
| `GET` | `/events/[eventId]/registration` | Mine, or `null` |
| `GET` | `/events/[eventId]/payment` | Status, every receipt sent, and whether one can be sent now |
| `POST` | `/events/[eventId]/payment/receipt` | Form data: `receipt` (file), `reference?`. The first receipt, or a replacement for one still waiting |
| `POST` | `/events/[eventId]/payment/resubmit` | The same, after a rejection |
| `GET` | `/payments/[paymentId]/receipt` | `{ url }` of my own receipt, for 60 seconds |
| `GET` | `/events/[eventId]/milestones` | `{ milestones, completed, total }` |
| `GET` | `/events/[eventId]/schedule`, `/resources`, `/rules` | Published entries. The schedule only for registered participants |
| `GET` | `/my-events` | |
| `GET` | `/announcements`, `/announcements/[announcementId]` | |
| `POST` | `/announcements/[announcementId]/read` | |
| `GET` | `/notifications` | `{ notifications, unread }` |
| `PATCH` | `/notifications/[notificationId]/read` | |
| `POST` | `/notifications/read` | Marks all as read |

A registration's `qrToken` is `null` until it is confirmed.

## For organisers

| | `/api/ops` | Who | |
| --- | --- | --- | --- |
| `GET` | `/payments?eventId=&status=` | Admin | Receipts, who hasn't sent one, totals, figures for each event |
| `GET` | `/payments/[paymentId]` | Admin | One, with its history and a link to the file for 60 seconds |
| `POST` | `/payments/[paymentId]/approve` | Admin | |
| `POST` | `/payments/[paymentId]/reject` | Admin | `{ reason }` |
| `GET` `POST` | `/announcements` | Staff | `{ eventId?, title, content, category, priority, visibility }`. Starts as a draft |
| `PATCH` | `/announcements/[announcementId]` | Writers | |
| `POST` | `/announcements/[announcementId]/publish` | Writers | `{ publishAt? }`. Now, or at that time |
| `POST` | `/announcements/[announcementId]/archive` | Writers | |
| `GET` `PATCH` | `/events/[eventId]/portal` | Admin | Settings. Send only what changes |
| `GET` `POST` `PATCH` | `/events/[eventId]/content/[kind]` | Admin | `kind` is `milestones`, `schedule`, `resources` or `rules`. `PATCH { ids }` sets the order |
| `PATCH` `DELETE` | `/events/[eventId]/content/[kind]/[itemId]` | Admin | |

*Writers* are admins, and staff allowed to write for that event.

## Errors worth handling

| Status | Code | When |
| --- | --- | --- |
| 409 | `DUPLICATE` | Already registered; the email has an account; the payment was already decided |
| 409 | `LIMIT_REACHED` | The event is full, or ten receipts were sent for one registration |
| 422 | `VALIDATION_ERROR` | Registration is closed, the payment deadline has passed, the file isn't what it claims to be |
| 501 | `NOT_IMPLEMENTED` | The server has no service-role key, so it can't store receipts |

Existing endpoints changed in two ways, both optional: participants may carry `details` (the team and answers), and staff `announcementEventIds`.
