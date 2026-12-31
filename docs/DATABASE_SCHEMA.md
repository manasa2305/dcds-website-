# Database schema

PostgreSQL on Supabase. The migrations in `supabase/migrations` are the source of truth, applied in order:

| File | |
| --- | --- |
| `…0100_schema` | Tables, constraints, indexes |
| `…0200_security` | Account triggers, permission checks, row level security, grants |
| `…0300_views` | What the API reads |
| `…0400_events_participants` | Functions for events, registrations, import, staff |
| `…0500_attendance` | Check-in functions |
| `…0600_goodies` | Inventory and distribution functions |
| `…0700_statistics` | Dashboard figures, and who may call which function |
| `20261227…` (four files), `20261228…` | The participant portal. See [PARTICIPANT_PORTAL_IMPLEMENTATION.md](PARTICIPANT_PORTAL_IMPLEMENTATION.md#database-changes) |
| `20261230000100_event_days_and_live_passes` | Events of several days, attendance each morning and evening, QR passes that keep changing |
| `20261231000100_account_invitations` | Who has been invited to set up an account, and how it went |
| `20270101000100_assistant_limits` | How often the assistant may be asked |
| `20270102000100_faster_imports` | An index, so an import looks people up instead of comparing each one with everybody |
| `20270103000100_status_by_time` | Events that open and close by their own times. `events.status` and `portal_status` may be `AUTO`; read `event_details` and `portal_events` for the status of this moment |
| `20270104000100_event_posters` | The public `event-posters` bucket. `banner_url` may also be `/posters/...`, a poster uploaded here |
| `20270105000100_goodies_by_pass` | Handing out goodies by scanning a pass. Until it is applied every scan there fails, and everything else works |

## Tables

```mermaid
erDiagram
  profiles ||--o{ event_staff : "is assigned by"
  events ||--o{ event_staff : has
  events ||--o{ event_registrations : has
  participants ||--o{ event_registrations : makes
  event_registrations ||--o{ attendance : "checked in by"
  events ||--o{ goodies : stocks
  goodies ||--o{ goodie_issues : "handed out as"
  event_registrations ||--o{ goodie_issues : receives
  goodies ||--o{ inventory_movements : "changes by"
  events ||--o{ audit_logs : records
```

| Table | Holds | Constraints that matter |
| --- | --- | --- |
| `profiles` | Name, email and role of each account | `id` is the Supabase Auth user. `role` starts as `PARTICIPANT`; an admin makes staff and admins |
| `events` | Events | End after start, `end_date` null or after `event_date`, capacity above 0 |
| `participants` | People, once each | `identity_key` unique: email and name, or phone and name |
| `event_registrations` | A person in an event, with their code. `qr_token` is no longer used | Unique: person in an event, registration number in an event (any case), code in an event, QR token |
| `attendance` | Check-ins | `registration_id`, `day` and `slot` unique together, so one for each morning and evening |
| `goodies` | Items and stock | `available_stock` between 0 and `total_stock`. Name unique in an event |
| `goodie_issues` | Every item handed out | `request_id` unique. Same event as the registration and the item |
| `event_staff` | Who works on what | Unique pair |
| `inventory_movements` | Every change of stock | Signed; an item's movements add up to its `available_stock` |
| `audit_logs` | Who did what | `metadata` is JSON |

**Added to the brief's fields**, because the screens need them: `events.start_time`, `end_time`, `capacity`, `code_prefix`, `last_code_number` and the `DRAFT` status;
`event_registrations.code`; `goodies.initial_stock`, `low_stock_at`, `staff_can_issue`; `goodie_issues.request_id`;
and `event_id` on `attendance` and `goodie_issues`, so a composite foreign key can refuse records that mix two events.

**Same person or not?** Team mates often register with one email, so an email alone doesn't identify someone. The email *and* name do,
or the phone and name when there is no email. With neither, each entry is a new person.

## Permissions

Four checks, one behind the other:

1. The API checks the session with Supabase and reads the role from `profiles`.
2. It checks the event assignment.
3. **Reading:** row level security filters every table for the person asking. The API uses their token, never the service-role key.
4. **Writing:** nobody has permission to write to a table, not even admins. Changes go through functions that check the caller again,
   apply the rules and write the audit log.

The fourth goes further than policies such as "admins may update events". The anon key is public, so an admin's browser could otherwise
change stock directly, with no movement and no log entry.

| Table | Admin reads | Staff read |
| --- | --- | --- |
| `events`, `event_registrations`, `participants`, `attendance`, `goodies`, `goodie_issues` | All | Assigned events |
| `profiles` | All | Their own |
| `event_staff` | All | Their own |
| `inventory_movements` | All | None |
| `audit_logs` | All | Assigned events, except staff changes |

Signed-out people read nothing. Views use `security_invoker`, so the same policies apply to them.

## Functions

Called with `rpc`, by signed-in people only.

| Function | Who |
| --- | --- |
| `create_event`, `update_event` | Admin |
| `register_participant`, `import_participants`, `update_registration`, `remove_registration` | Admin |
| `create_goodie`, `update_goodie`, `adjust_stock` | Admin |
| `set_staff` | Admin |
| `check_in`, `check_in_by_qr`, `issue_goodie`, `issue_goodie_by_qr` | Assigned staff, admin |
| `my_pass` | The participant, for their own |
| `event_stats`, `overall_stats` | Anyone, counting only what they may read |

A refusal raises `P0001` with the message for the organiser and the API's error code in `hint`.

**When two things happen at once**

- *Check-in:* the second insert waits for the first, meets the unique constraint and does nothing. The first record is returned.
- *Issuing:* the goodie's row is locked first, so everyone issuing that item takes turns. Stock, limit and `request_id` are judged on settled figures, and the issue, stock, movement and log are saved together or not at all.
- *Registering:* the event's row is locked, so capacity and codes stay right.

## Indexes

Beyond the unique ones: registrations by person; attendance, issues and audit log by event and time; issues by item and person (the limit check); movements by item and time; staff by event.
