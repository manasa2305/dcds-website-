# Participant portal API

The [rules for every endpoint](API_CONTRACT.md#rules-for-every-endpoint) apply: the same envelope, sign-in and error codes. Answers are defined in
[`src/types/portal.ts`](../src/types/portal.ts) and requests in [`src/lib/validations/portal.ts`](../src/lib/validations/portal.ts). The pages and the server share both.

## For everyone

No sign-in, and the same answer for everyone.

| | `/api/public` | |
| --- | --- | --- |
| `GET` | `/events` | `{ events, announcements }`: published events, and announcements for everybody |
| `GET` | `/events/[eventId]` | `{ event, milestones, schedule, rules, resources, announcements }`, public parts only. 404 when it isn't published |

## For participants

All need a participant account that organisers made. Admins and staff get 403. With a temporary password every one answers 403 `PASSWORD_CHANGE_REQUIRED`.

**No endpoint takes a participant or registration ID.** The server uses the caller's own registration for the event in the address.

| | `/api/portal` | |
| --- | --- | --- |
| `GET` `PATCH` | `/me` | Profile. Only `phone` can be changed; anything else sent is ignored |
| `GET` | `/dashboard` | My events, latest announcements, dates coming up |
| `GET` | `/events/[eventId]` | A published event, with how to pay. Others are 404 |
| `GET` | `/events/[eventId]/registration` | Mine, or `null` |
| `GET` | `/events/[eventId]/pass` | `{ code, refreshInMs, validForMs }`: what the QR code holds now. 404 until `ticketReady` |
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

A registration's `ticketReady` is `false` until it is confirmed and `paymentStatus` is `APPROVED` or `NOT_REQUIRED`. `checkIns` has each morning and evening attended. `teamMates` has the names of others in the same team.

## For organisers

| | `/api/ops` | Who | |
| --- | --- | --- | --- |
| `GET` | `/accounts` | Admin | Everyone registered, with `status`: `NONE`, `TEMPORARY` (hasn't logged in) or `ACTIVE` |
| `POST` | `/accounts` | Admin | `{ rows: [{ name, email, registrationNumber }], check?, renew? }`. One result for each row, in order: `READY`, `CREATED`, `RENEWED`, `LINKED`, `DUPLICATE` or `FAILED`, with a message, and `temporaryPassword` when one was made. `check` changes nothing and takes 5,000 rows; otherwise 25 at a time |
| | `/accounts/invitations` | Admin | See [PARTICIPANT_INVITATIONS.md](PARTICIPANT_INVITATIONS.md) |
| `POST` | `/accounts/[participantId]/password` | Admin | A new temporary password. Ends their sessions |
| `GET` | `/payments?eventId=&status=` | Admin | Receipts, who hasn't sent one, totals, figures for each event |
| `GET` | `/payments/[paymentId]` | Admin | One, with its history and a link to the file for 60 seconds |
| `POST` | `/payments/[paymentId]/approve` | Admin | |
| `POST` | `/payments/[paymentId]/reject` | Admin | `{ reason }` |
| `GET` `POST` | `/announcements` | Staff | `{ eventId?, title, content, category, priority, visibility }`. Starts as a draft |
| `PATCH` | `/announcements/[announcementId]` | Writers | |
| `POST` | `/announcements/[announcementId]/publish` | Writers | `{ publishAt? }`. Now, or at that time |
| `POST` | `/announcements/[announcementId]/archive` | Writers | |
| `GET` `PATCH` | `/events/[eventId]/portal` | Admin | Settings. Send only what changes |
| `POST` | `/events/[eventId]/poster` | Admin | A form with `poster`: JPG, PNG or WebP, up to 4 MB. Answers with the settings. Its `bannerUrl` is then `/posters/...` on this site. `PATCH { bannerUrl: null }` on the settings removes it |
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
