# Participant portal

Participants sign up, find events, register, send a payment receipt, get their QR pass and follow the event, at `/portal`.
It is part of the same site, database and sign-in as EventOps. **A registration made in the portal is an ordinary row in
`event_registrations`**, so check-in, goodies, reports and exports work with it unchanged.

| More | |
| --- | --- |
| [PARTICIPANT_PORTAL_API.md](PARTICIPANT_PORTAL_API.md) | Endpoints |
| [PAYMENT_WORKFLOW.md](PAYMENT_WORKFLOW.md) | Fees, receipts, approval |
| [ANNOUNCEMENT_SYSTEM.md](ANNOUNCEMENT_SYSTEM.md) | Announcements and notifications |
| [PARTICIPANT_PORTAL_SECURITY.md](PARTICIPANT_PORTAL_SECURITY.md) | Who can reach what |

## Set it up

### Database

The four new migrations add to the seven existing ones. None of those was edited, so this works on a database already in use:

```bash
npx supabase db push --remote
```

Or paste the four `20261227…` files into the SQL editor, in order. They also make the private `payment-receipts` bucket.

> **After this, a new account is a participant unless an admin says otherwise.** Accounts that exist keep their role.

### Supabase settings

In the hosted project, under **Authentication**:

| Setting | Value | Otherwise |
| --- | --- | --- |
| Allow new users to sign up | On | Nobody can sign up |
| Confirm email | **On** | Someone could sign up with another person's address. Records entered by organisers are then never linked to an account |
| Minimum password length | 8 | The form asks for 8 in any case |
| Site URL | The site's address | Links in emails open the wrong site |
| Redirect URLs | `https://your-site/**`, and `http://localhost:3000/**` for development | Confirmation and reset links are refused |
| Custom SMTP | A mail service of your own | Supabase's own mailer sends only a few emails an hour, and is for trying things out |
| Rate limits, emails and sign-ups | Raise them before opening registration | Sign-ups go through this site's server, so Supabase counts them all as coming from one place |

### Environment variables

Nothing new. `SUPABASE_SERVICE_ROLE_KEY` is now needed for receipts as well as for accounts. The portal has no demo mode: with
`NEXT_PUBLIC_API_MODE=mock` its pages say they need the live server, rather than show invented registrations or payments.

### Open an event to participants

1. **Events → the event → Participant portal.**
2. In *Settings*, fill in registration, payment, questions and the description, and save each part.
3. Add the timeline, schedule, rules and resources. Each entry is a draft until you publish it.
4. Tick **Show this event in the participant portal** and set the status to **Registration open**.

## What was there, and what was reused

| Existing | How the portal uses it |
| --- | --- |
| Supabase Auth, `profiles` | Same accounts, with a third role, `PARTICIPANT` |
| `participants`, `event_registrations`, codes, QR tokens | Same tables. Portal registrations get the next `CODE-001` number |
| Attendance, goodies, reports, import | Unchanged. An unpaid registration can't check in or receive items |
| `audit_logs` | Every portal action by an organiser or participant that changes a record |
| Response envelope, error codes, validation helpers | Same |
| Buttons, forms, tables, dialogs, fonts, tokens | Same. The portal has its own layout and navigation |

## Database changes

| File | |
| --- | --- |
| `…0100_portal_accounts` | The `PARTICIPANT` role, and the link from a person to an account |
| `…0200_portal_tables` | New tables and columns, the storage bucket |
| `…0300_portal_security` | Row level security and views |
| `…0400_portal_functions` | Every change participants and organisers can make |

**New tables:** `event_portal_settings`, `payment_submissions`, `announcements`, `announcement_reads`, `event_milestones`, `event_schedule`, `event_resources`, `event_rules`, `notifications`.

**New columns:**

| Table | Columns |
| --- | --- |
| `participants` | `user_id`, `student_number`, `from_account` |
| `event_registrations` | `payment_status`, `amount_due`, `registration_source`, `registration_data`, `submitted_at`, `approved_at`. `registration_status` can also be `PENDING` |
| `event_staff` | `can_announce` |

## Registration

```mermaid
stateDiagram-v2
  [*] --> CONFIRMED: registers, free event
  [*] --> PENDING: registers, event with a fee
  PENDING --> CONFIRMED: an admin approves the receipt
  PENDING --> CANCELLED: an admin cancels
  CONFIRMED --> CANCELLED: an admin cancels
```

- **`PENDING` holds a place** but has no pass. Otherwise people who paid could find the event full. *Payments → Waiting for a receipt* lists who is holding one without paying, and can cancel them.
- **What someone entered is kept with the registration** (`registration_data`). Editing a profile later doesn't change it.
- **An event's own questions are data, not columns.** An admin adds them for each event, and the database checks the answers.
- **One person registers a team.** The others are names on that registration, so a team has one pass. If every member should check in alone, set the team size to 1 and ask for the team name as a question.
- **Someone an organiser already entered** gets that registration in their account when both name and email are the same and they have confirmed the email.

## Progress

An event's milestones have real dates. Unless an admin sets one by hand, it is upcoming before its start, current until its end, and
completed after that. One without an end is a moment, so it is completed once its time has come. Progress is completed milestones out of published
ones, and nothing is shown when there are none. **There is no scoreboard**, because no CTF platform is connected. Organisers publish results as announcements.

## Pages

| Portal | |
| --- | --- |
| `/` | Front page: the sign-in form with a Participant, Organiser and Admin choice. Anyone still signed in goes to their dashboard |
| `/portal/login`, `signup`, `forgot-password`, `reset-password` | Open to everyone |
| `/portal/login` and `/ops/login` | The same sign-in page, with a Participant, Organiser and Admin choice. The choice grants nothing: the account's role decides where someone lands |
| `/portal/dashboard` | Counts, what needs doing, my events, announcements, dates coming up |
| `/portal/events`, `/portal/events/[eventId]` | Finding events, and one event |
| `/portal/events/[eventId]/register`, `…/payment` | Registering, and sending a receipt |
| `/portal/my-events`, `/portal/my-events/[eventId]` | My registrations; one with its pass, progress, schedule, rules |
| `/portal/schedule/[eventId]`, `/portal/resources/[eventId]` | |
| `/portal/announcements`, `/portal/announcements/[announcementId]` | |
| `/portal/notifications`, `/portal/profile` | |

| EventOps | Who |
| --- | --- |
| `/ops/payments` | Admins |
| `/ops/announcements` | Admins, and staff for their events. Staff write only where an admin allowed it |
| `/ops/events/[eventId]/portal` | Admins |

## What changed in EventOps

- *Payments* and *Announcements* in the navigation, *Participant portal* on an event, and *Can write announcements* when editing staff.
- A participant's details show the team and answers they gave.
- A participant who opens `/ops` is taken to `/portal`. `/api/session` and every other older endpoint refuse them with 403.

## Limits

- **Nothing is emailed except confirmation and password links.** News appears in the portal.
- **Pages ask for news every 30 to 60 seconds.** Nothing is pushed.
- **Money isn't checked automatically.** A person compares the receipt with the bank account.
- **Receipts can be up to 4 MB**, because some hosts, Vercel among them, refuse larger requests.
- **Participants can't cancel or change a registration.** They ask an organiser.
- **Admins can't view the portal as a participant.** That would need a way to act as someone else. To try it, sign up with another email.
- **Banners and resources are links.** The portal stores no files but receipts.
- **Not tested against a hosted Supabase project**, only against its real servers running locally.

## For the merge

Files both sides use were touched lightly: `src/types/schemas.ts` (two optional fields), `src/lib/api/http.ts` (two exports), `src/lib/permissions.ts`,
`src/components/ops/layout/nav.ts` and `OpsShell.tsx`, `StaffForm.tsx`, `EventDetails.tsx`, `ParticipantDetails.tsx`. **Apply the migrations before deploying the code**, because the new code reads the new columns.
