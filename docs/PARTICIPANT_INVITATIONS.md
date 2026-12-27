# Participant invitations

An admin creates accounts from VIT's list, then sends each person an email with a link to choose a password. Supabase Auth makes the links, sends the emails and keeps the passwords. EventOps only remembers whom to send to and how it went.

## Set it up

Do these in order, before deploying the code.

1. **Database.** Apply `20261231000100_account_invitations.sql`. It adds one table and three functions, and changes no existing record.
2. **SMTP.** In Supabase, **Authentication > Emails > SMTP Settings**, turn on Custom SMTP. For Gmail: host `smtp.gmail.com`, port `587`, the Gmail address as user and sender, and an [app password](https://myaccount.google.com/apppasswords). The password is kept in Supabase alone.
3. **Templates.** In **Authentication > Emails > Templates**, paste the file's whole contents as the message:

   | Template | Subject | File |
   | --- | --- | --- |
   | Invite user | `Set up your DSCS Events account` | `supabase/templates/invite.html` |
   | Reset password | `Choose your DSCS Events password` | `supabase/templates/recovery.html` |

   Change them in the repository first, then paste again. Supabase doesn't read the repository.
4. **Addresses.** In **Authentication > URL Configuration**, set *Site URL* to the site's address, without a slash at the end: the logo and links in the emails start with it. Under *Redirect URLs*, have `https://your-site/**`.
5. **Expiry.** In **Authentication > Sign In / Providers > Email**, set *Email OTP Expiration* to `86400` seconds, which is a day and the most Supabase allows. It starts at an hour, too short for people who read email in the evening.
6. **Hourly limit.** In **Authentication > Rate Limits**, raise *emails sent* to about `400` an hour. It starts at 30 with Custom SMTP, so 300 invitations would stop after 30.
7. **Vercel.** `SUPABASE_SERVICE_ROLE_KEY` has to be there. Set `SITE_URL` if the site doesn't use Vercel's production address. For the first test, set `INVITATION_TEST_ADDRESSES` as below. Redeploy after a change.

## Test it first

1. Set `INVITATION_TEST_ADDRESSES` to your team's addresses, with commas between them, and redeploy. The accounts page says *Test mode*, and everyone else is marked as failed instead of being emailed.
2. Import yourselves as participants of a test event, create the accounts and send. Use a Gmail and a VIT (Outlook) address.
3. Look at the email on a phone and a computer, open the link, choose a password, and look for *Accepted* in the list. Open the link again: it should say that it was used.
4. Empty `INVITATION_TEST_ADDRESSES` and redeploy.

## Send

In **EventOps > Participant accounts**, for admins only:

1. Upload the CSV, check it, and press **Create accounts**. Nobody is emailed yet. People who have an account keep it.
2. In *Everyone registered*, choose an event if you want only its people, then **Send invitations**.
3. Keep the page open. It sends up to 60 a minute, so 300 people take about five minutes. If it closes, **Continue sending** goes on where it stopped.

| Status | Means |
| --- | --- |
| Not invited | Has an account and nothing was sent |
| Pending | In line |
| Sent | The mail server took it. It may still bounce: that notice goes to the sender's inbox |
| Failed | With the reason. **Try again** sends it to the same account |
| Accepted | They chose a password, which is certain |

Supabase doesn't say whether an email reached the inbox or was opened, so no status claims that.

- **Nobody gets two by accident.** Each person has one place in the line, two admins at once share it, and *Send again* waits five minutes. Whoever has a password is left out.
- **If sending is cut off** in the middle of one email, that one is marked as failed with a note that it may have arrived. It is never sent again by itself.
- **When the mail server or the hourly limit refuses**, sending stops, says why, and keeps the rest in line.
- **Gmail** sends about 500 emails a day for an ordinary account.

## When a link doesn't work

A link works once and expires. *Send again* ends the one before. The page it opens then offers **Ask for a new one**, and so does the email: people get it themselves with their email address, without an organiser.

Some mail systems open links to check them, which uses a link up before the person does. Outlook at a university may do this. They then use **Ask for a new one** too. If it happens to many, change `{{ .ConfirmationURL }}` in the templates to a page of ours that asks for a click first.

Someone who opened a link and chose no password gets the *Reset password* email the next time, because Supabase invites a proven address only once. It leads to the same page.

## What is kept

`account_invitations` holds the person, the status, the number of tries, a plain reason for a failure, who asked and when. It has no link, password or SMTP setting. Only admins can read it, and only the server can change it.

The name, registration ID and events are copied to the account's metadata for the template. The role in the metadata is a label: what someone may do comes from `profiles`, as before.

## API

| Method | Path | Who | What |
| --- | --- | --- | --- |
| `GET` | `/api/ops/accounts/invitations` | Admin | `{ ready, testing }` |
| `POST` | `/api/ops/accounts/invitations` | Admin | `{ participantIds, again? }`. Puts people in line and answers `{ queued }`. Sends nothing |
| `POST` | `/api/ops/accounts/invitations/send` | Admin | Sends for up to 15 seconds. Answers `{ sent, failed, waiting, problem }`. Call again while `waiting` isn't 0 |

`POST /api/ops/accounts` takes `invite: true` to make accounts without a temporary password, and `GET /api/ops/accounts` gives each person's `invitation`.
