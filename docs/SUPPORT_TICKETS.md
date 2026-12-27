# Support tickets

Participants ask for help in the portal, and organisers answer in EventOps. It reuses the accounts, roles, private storage, notifications and components that were already there.

## Set it up

1. **Database.** Apply `20261229000100_support_tables.sql`, then `20261229000200_support_functions.sql`. They need the migrations before them, `20261228000100_portal_access.sql` included. They add tables and one kind of notification, and change no existing record. **Apply them before deploying the code.**
2. **Files** need `SUPABASE_SERVICE_ROLE_KEY` on the server, as receipts do.
3. **Who answers.** Admins see every ticket. In **EventOps > Support > Manage support**, choose the categories each staff member handles. Until then staff see only tickets assigned to them.
4. **Email** is optional. Set these on the server, then restart or redeploy:

| Variable | Example |
| --- | --- |
| `SMTP_HOST` | `smtp.gmail.com` |
| `SMTP_PORT` | `587` |
| `SMTP_USER` | the Gmail address |
| `SMTP_PASSWORD` | an [app password](https://myaccount.google.com/apppasswords), never the account's own |
| `SUPPORT_EMAIL_FROM` | `DSCS Support <address@gmail.com>` |
| `SITE_URL` | `https://...`, for the links. Vercel fills it in when it is empty |

## Pages

| Page | For | What it does |
| --- | --- | --- |
| `/portal/support` | Participants | Categories and the latest tickets |
| `/portal/support/new` | Participants | The form, a check before sending, then the ticket number |
| `/portal/support/tickets` | Participants | Their tickets: search, filters, sorting |
| `/portal/support/tickets/[id]` | Participants | Conversation, files, history and reply |
| `/ops/support` | Admins, staff | The queue |
| `/ops/support/[id]` | Admins, staff | Reply or internal note, status, priority, assignment |
| `/ops/support/settings` | Admins | Figures, categories and their questions, agents, rules, unsent emails |

## Statuses

`OPEN`, `IN_PROGRESS`, `WAITING_FOR_USER`, `RESOLVED`, `CLOSED`.

- The first public reply to an open ticket makes it *in progress*. A reply can also ask for more information or resolve the ticket.
- A participant's reply to a ticket that waits for them, is resolved or is closed makes it *open*, or *in progress* if an admin sets that.
- Resolved tickets close after 7 days, and closed ones can be reopened by a reply for 14. Admins can change both. There is no timer: tickets close when someone next looks at tickets.

## Who sees what

- A participant sees their own tickets, without internal notes, the notes' files, or who wrote a reply. The database enforces this too, not only the site.
- Staff see tickets in their categories or assigned to them. They can take a ticket nobody has and give it back. Only admins assign to others.
- Files are checked by their contents and stored privately. They open through links that last a minute.
- Limits for one participant: 5 tickets an hour and 15 a day, 20 replies an hour. For everyone: 40 files an hour.
- The same form or reply sent twice is saved once.

## Email

An email is saved in `support_notification_logs` together with the change it is about, and sent after the answer has gone out. So a mail server that is down never costs a ticket. Each email gets three tries. After a day, or three failures, it waits for **Try again** in *Manage support*. Confirmations don't repeat what the participant wrote; emails about a reply hold its first 200 characters.

The same news appears under Notifications in the portal, with or without email.

## API

Under `/api/portal/support` for participants: `GET /categories`, `GET` and `POST /tickets`, `GET /tickets/[id]`, `POST /tickets/[id]/messages`, `POST /tickets/[id]/attachments`, `GET /attachments/[id]`.

Under `/api/ops/support` for organisers: `GET /tickets`, `GET` and `PATCH /tickets/[id]`, `POST /tickets/[id]/messages`, `POST /tickets/[id]/attachments`, `GET /attachments/[id]`. For admins: `GET` and `POST /categories`, `PATCH /categories/[id]`, `GET /agents`, `PATCH /agents/[id]`, `GET` and `PATCH /settings`, `GET /metrics`, `GET /emails`, `POST /emails/[id]/retry`.

`src/types/support.ts` has the form of every answer, and `src/lib/validations/support.ts` that of every request.

## Limits

- Someone who can't log in can't write a ticket. They need another way to reach the organisers.
- Organisers get no notification inside EventOps. They get an email about replies, if email is set up, and none about new tickets.
- Files aren't scanned for viruses.
