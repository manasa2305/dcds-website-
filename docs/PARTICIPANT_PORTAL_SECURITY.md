# Participant portal security

**Anyone can open the public pages, and participants are people we don't know**, so every rule is enforced where it can't be got around: in the database. The API checks again, and the pages only hide what isn't useful.

## Layers

1. **Pages.** `src/proxy.ts` sends signed-out visitors to the sign-in page. A convenience, not protection.
2. **API.** `requireParticipant`, `requireAuth` (staff) or `requireAdmin` on every route. The role is read from the database for each request.
3. **Row level security.** Reads use the caller's own token.
4. **Functions.** Nobody can write to a table. Every change goes through a function that checks who is calling and works out the rest itself.

The public key and address of Supabase are in every browser, so people can skip 1 and 2. The tests do exactly that.

## Who can do what

| | Participant | Staff | Admin |
| --- | --- | --- | --- |
| Own profile, registrations, receipts, notifications | Read, and change through the forms | | |
| Other participants | No | At their events | Yes |
| Published events, rules, timeline, schedule | Anyone reads | At their events | Write |
| Notes on the schedule | When registered | At their events | Write |
| Payments and receipts | Own | **No** | Decide |
| Internal announcements | **No** | At their events | Write |
| Attendance, inventory | Only whether they themselves checked in | At their events | Yes |
| Roles | No | No | Yes |

## Decisions

- **Nobody can sign up.** It is off in Supabase, and the site has no form or endpoint for it. If someone turned it on, a new account would still open nothing, because no participant is linked to it.
- **A new account is a participant, whatever its details say.** Only an admin, or `npm run user:create` with the service-role key, makes staff.
- **A temporary password opens nothing but the page that replaces it.** The database enforces it, for the API and for direct requests, and only a changed password lifts it.
- **The server decides whose data it is.** Portal endpoints take an event, never a participant or registration, and find the caller's own.
- **Only the service role links an account to a participant**, by ID, and only when the emails match. An old account from when people could sign up is linked only if its owner had proven the email.
- **Temporary passwords are in one reply and no table.** Only an admin can ask for them, the reply is never cached, and Supabase Auth keeps a hash. The activity log says which participant got an account, but not which admin made it.
- **Support tickets** follow the same layers. Staff see only the categories an admin gave them. See [SUPPORT_TICKETS.md](SUPPORT_TICKETS.md#who-sees-what).
- **Visitors get answers from two functions**, `public_events` and `public_event_content`, and can read no table or view. Those give published things only, and never people, UPI details, the notes on a schedule, or resources and announcements for registered people. The answer is the same for everyone, signed in or not.
- **A ticket gives a code only when it can be used**: confirmed, and paid or free. See [Passes](#passes).
- **No one can act as a participant.** Admins have no view of the portal, on purpose.
- **What people type is shown as text.** Web addresses must be `https://`, and become links that tell the other site nothing about this one.
- **After signing in, people are sent only to pages under `/portal/`**, so a crafted link can't lead them elsewhere.
- **Asking to reset a password says the same thing** whether or not the address has an account.
- **Changing a password** asks for the current one. After a reset, every session ends.

## The service-role key

It ignores all of the above. The accounts script uses it on an organiser's computer, and the server for managing accounts and sending invitations, after checking for an admin, and storing a receipt, a support file or a poster, after checking the caller and the file. It never reaches the browser.

## Left to you

- Sending the logins, if you use temporary passwords. The CSV holds passwords, so send each person only their own, and delete it afterwards.
- How long to keep receipts. They hold personal data, and nothing deletes them automatically.

## Passes

A picture of a QR code is as good as the code, so one that never changed could be sent to a friend. Now:

1. The code says *this registration, in these 20 seconds*, signed with a key that is only in the database (`private.pass_key`). No role of the API can read it, the service role included.
2. The ticket page asks for a new code every 20 seconds, for the signed-in participant's own registration. The key is never sent to the phone, so the next code can't be worked out there.
3. The scanner takes the current code and the one before it. Older ones answer `EXPIRED_CODE`, and so do the passes from before this.
4. There is nothing to download, and organisers can't open anybody's code.

**What it costs:** the phone needs internet at the door. Without it the page takes the old code away, and organisers check the person in by name.

**What it can't stop:** someone who shares their password, or shows their screen in a live video call. The scanner therefore asks organisers to compare the name with the ID card.
