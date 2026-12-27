# Participant portal

Anyone can browse the published events at `/`. People registered on VIT's official site are imported by organisers, get a login from them,
and then see their own events, tickets, payments and news at `/portal`. **Nobody can sign up or register here.**
It is part of the same site, database and sign-in as EventOps. **A participant's registration is an ordinary row in
`event_registrations`**, so check-in, goodies, reports and exports work with it unchanged.

| More | |
| --- | --- |
| [PARTICIPANT_PORTAL_API.md](PARTICIPANT_PORTAL_API.md) | Endpoints |
| [PAYMENT_WORKFLOW.md](PAYMENT_WORKFLOW.md) | Fees, receipts, approval |
| [ANNOUNCEMENT_SYSTEM.md](ANNOUNCEMENT_SYSTEM.md) | Announcements and notifications |
| [PARTICIPANT_PORTAL_SECURITY.md](PARTICIPANT_PORTAL_SECURITY.md) | Who can reach what |

**Support tickets** have a page of their own: [SUPPORT_TICKETS.md](SUPPORT_TICKETS.md).

## Set it up

### Database

The migrations add to the ones before them, and none that was applied has been edited, so this works on a database already in use:

```bash
npx supabase db push --remote
```

Or paste the files that are missing into the SQL editor, in order. They also make the private `payment-receipts` bucket.
Apply `20261228000100_portal_access` **before** deploying the code that came with it.

> **After this, a new account is a participant unless an admin says otherwise.** Accounts that exist keep their role.

### Supabase settings

In the hosted project, under **Authentication**:

| Setting | Value | Otherwise |
| --- | --- | --- |
| Allow new users to sign up | **Off** | Strangers can make accounts. Those open nothing, but they don't belong there |
| Email provider | On | Nobody can log in |
| Minimum password length | 8 | The form asks for 8 in any case |
| Site URL | The site's address | Links in emails open the wrong site |
| Redirect URLs | `https://your-site/**`, and `http://localhost:3000/**` for development | Password links are refused |
| Custom SMTP | A mail service of your own | Supabase's own mailer sends only a few emails an hour, so *Forgot your password?* may not reach people, and no invitations can be sent |
| Rate limits, sign-ins | Raise them if many people log in from one network at once | They are told to wait a few minutes |

### Environment variables

Nothing new. `SUPABASE_SERVICE_ROLE_KEY` is now needed for receipts as well as for accounts. The portal has no demo mode: with
`NEXT_PUBLIC_API_MODE=mock` its pages say they need the live server, rather than show invented registrations or payments.

### Open an event to participants

1. **Events → the event → Participant portal.**
2. In *Settings*, fill in the dates, payment and the description, and save each part.
3. Add the timeline, schedule, rules and resources. Each entry is a draft until you publish it.
4. Tick **Show this event in the participant portal** and set the status. The event is now public.
5. Import the participants from VIT's list (**Participants → Import**), then give them their logins.

### Give participants their logins

**By email:** the usual way. Each person gets a link to choose a password. Set it up and send as in [PARTICIPANT_INVITATIONS.md](PARTICIPANT_INVITATIONS.md).

**As temporary passwords,** if you can't send email.

**In EventOps → Participant accounts** (admins only):

1. Upload a CSV with *Participant Name*, *Email Address* and *VIT Registration ID*. All three must match a registration that was already imported. Other columns are ignored.
2. Look over the check. Each row is ready, a duplicate, or failed with the reason. Nothing has been created yet.
3. Choose **I hand out temporary passwords**. **Create accounts**, then **Download logins** before leaving the page. The passwords are stored nowhere, so they can't be shown again.
4. Email each person only their own row, then delete the file. At first login they have to choose their own password.

If logins were lost, upload the file again with *Give new passwords to people who haven't logged in yet* ticked, or press **New password** beside one person.
The page also shows who has no account, who hasn't logged in and who is active. The site's server needs `SUPABASE_SERVICE_ROLE_KEY`.

**Or from the command line**, for a whole event without a CSV, by the same rules. On your own computer, with `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`:

```bash
npm run participants:accounts -- --event "Event name" --dry-run
```
```bash
npm run participants:accounts -- --event "Event name"
```

It makes one account for each imported person without one and writes a CSV with their temporary passwords to `credentials/`, which Git ignores.
**It sends nothing.** Email each person only their own row, then delete the file. At first login they have to choose their own password.

- Run it again after every import. Whoever has an account keeps it, and new events appear in it by themselves. `--all` does every event.
- It leaves out, and lists, people without an email and different people who share one. A login shows one person's records, so each needs an address of their own.
- `--reset someone@example.com` gives one person a new temporary password.
- An account belongs to a *person*, which is a name and an email. Import the same spelling each time, or the second is a new person whom the script lists.

## What was there, and what was reused

| Existing | How the portal uses it |
| --- | --- |
| Supabase Auth, `profiles` | Same accounts, with a third role, `PARTICIPANT` |
| `participants`, `event_registrations`, codes | Same tables and the same scanner. The pass is shown only here, and keeps changing |
| Attendance, goodies, reports, import | Unchanged. The import also takes an optional *team* column |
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
| `20261228000100_portal_access` | What anyone can see, accounts from organisers only, first-login password, fees for imported people, team mates, reminders |
| `20261230000100_event_days_and_live_passes` | The last day moves from the portal's settings to the event itself, and passes that keep changing |
| `20261231000100_account_invitations` | Who has been invited to set up an account, and how it went |

**New tables:** `event_portal_settings`, `payment_submissions`, `announcements`, `announcement_reads`, `event_milestones`, `event_schedule`, `event_resources`, `event_rules`, `notifications`.

**New columns:**

| Table | Columns |
| --- | --- |
| `participants` | `user_id`, `student_number`, `from_account` |
| `event_registrations` | `payment_status`, `amount_due`, `registration_source`, `registration_data`, `submitted_at`, `approved_at`. `registration_status` can also be `PENDING` |
| `event_staff` | `can_announce` |
| `profiles` | `must_change_password` |

## Registration

```mermaid
stateDiagram-v2
  [*] --> CONFIRMED: imported or added by an organiser
  CANCELLED --> CONFIRMED: an admin restores
  CONFIRMED --> CANCELLED: an admin cancels
```

- **Payment is apart from registration.** Someone imported into an event with a fee is confirmed, but their ticket has no QR code until an admin approves a receipt. See [PAYMENT_WORKFLOW.md](PAYMENT_WORKFLOW.md).
- **Name, email and registration number come from VIT's list.** Participants change only their phone number. Organisers correct the rest under *Participants*.
- **Registering in the portal is closed.** Registrations made while it was open stay as they are, including `PENDING` ones, their answers and their teams.
- **People with the same team name in one event are a team.** Each has a ticket, and sees the names of the others and nothing more.
- **An account is linked by participant ID, by the script alone.** Knowing someone's name and email gets nobody their registration.

## Progress

An event's milestones have real dates. Unless an admin sets one by hand, it is upcoming before its start, current until its end, and
completed after that. One without an end is a moment, so it is completed once its time has come. Progress is completed milestones out of published
ones, and nothing is shown when there are none. **There is no scoreboard**, because no CTF platform is connected. Organisers publish results as announcements.

## Pages

| Portal | |
| --- | --- |
| `/` | Published events by date, upcoming or past, and public announcements. No account needed |
| `/portal/events/[eventId]` | One event: description, schedule, timeline, rules, public resources and announcements. No account needed |
| `/portal/login` | For participants, with what the organisers sent. It asks for no role: the server reads it from the account |
| `/portal/forgot-password`, `reset-password` | Open to everyone |
| `/ops/login` | For admins and the organising committee |
| `/portal/dashboard` | Next event and its ticket, what needs doing, counts, notifications, announcements, dates coming up |
| `/portal/events/[eventId]/payment` | How to pay, and sending a receipt |
| `/portal/my-events`, `/portal/my-events/[eventId]` | My registrations; and the hub of one: ticket, announcements, CTF, schedule, timeline, rules, resources, team, payment |
| `/portal/schedule/[eventId]`, `/portal/resources/[eventId]` | |
| `/portal/announcements`, `/portal/announcements/[announcementId]` | |
| `/portal/notifications`, `/portal/profile` | |

| EventOps | Who |
| --- | --- |
| `/ops/accounts` | Admins |
| `/ops/payments` | Admins |
| `/ops/announcements` | Admins, and staff for their events. Staff write only where an admin allowed it |
| `/ops/events/[eventId]/portal` | Admins |

## What changed in EventOps

- *Payments* and *Announcements* in the navigation, *Participant portal* on an event, and *Can write announcements* when editing staff.
- A participant's details show the team and answers they gave.
- A participant who opens `/ops` is taken to `/portal`. `/api/session` and every other older endpoint refuse them with 403.

## Limits

- **Emails are invitations, password links and support tickets.** Other news appears in the portal.
- **Pages ask for news every 30 to 60 seconds.** Nothing is pushed.
- **Money isn't checked automatically.** A person compares the receipt with the bank account.
- **Receipts can be up to 4 MB**, because some hosts, Vercel among them, refuse larger requests.
- **Participants can't cancel or change a registration.** They ask an organiser.
- **Admins can't view the portal as a participant.** That would need a way to act as someone else. To try it, import yourself with another email and run the script.
- **Resources are links.** The portal stores no files but receipts, support files and posters.
- **Posters are public.** Anyone who has the address of one can open it, also before its event is published. They can't be listed.
- **Not tested against a hosted Supabase project**, only against its real servers running locally.

## For the merge

Files both sides use were touched lightly: `src/types/schemas.ts` (two optional fields), `src/lib/api/http.ts` (two exports), `src/lib/permissions.ts`,
`src/components/ops/layout/nav.ts` and `OpsShell.tsx`, `StaffForm.tsx`, `EventDetails.tsx`, `ParticipantDetails.tsx`. **Apply the migrations before deploying the code**, because the new code reads the new columns.
