# Announcements and notifications

An **announcement** is written by an organiser. A **notification** is a line in one person's list saying something concerns them, and links to it.

## Who sees an announcement

| Visibility | Seen by | Notified |
| --- | --- | --- |
| `PUBLIC` | Every participant | Every participant |
| `EVENT` | Every participant who can see the event | Those registered |
| `REGISTERED` | Those registered for the event | Those registered |
| `INTERNAL` | Admins, and staff of the event | Nobody |

Registered means not cancelled. Row level security decides this, so an internal announcement can't be reached through the API or directly.

## Status

`DRAFT` → `PUBLISHED` → `ARCHIVED`. An archived one can be published again.

- **Scheduled** is `PUBLISHED` with a time to come. Participants don't see it before then.
- There is no timer. The notifications are made when a participant next asks for theirs after that time, and once only. The announcement itself appears on time either way.
- Editing a published one changes it at once and notifies nobody again.

## Who can write

Admins, for every event and for everyone. Staff only for events where an admin ticked *Can write announcements* (Settings → Staff), and never `PUBLIC`.

## Notifications

| Type | Made when |
| --- | --- |
| `REGISTRATION` | Someone registers, or their registration is confirmed, cancelled or restored |
| `PAYMENT` | A receipt arrives, is approved or is rejected |
| `ANNOUNCEMENT` | One that is for them is published |
| `SCHEDULE` | The schedule, date, time or venue of their event changes. One unread message for each event, however often it is edited |
| `EVENT_STATUS` | An admin changes the status participants see, or completes or cancels the event |

The bell shows how many are unread, checked every 30 seconds. Reading an announcement also marks its notification as read.
Nothing goes out by email or SMS, because no such service is set up. To add one, send from the place that makes the rows: `private.notify` in `…0400_portal_functions.sql`.
