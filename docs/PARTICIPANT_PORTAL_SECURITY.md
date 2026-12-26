# Participant portal security

**Strangers can now make accounts**, so every rule is enforced where a stranger can't get around it: in the database. The API checks again, and the pages only hide what isn't useful.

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
| Published events, rules, timeline | Read | At their events | Write |
| Schedule | When registered | At their events | Write |
| Payments and receipts | Own | **No** | Decide |
| Internal announcements | **No** | At their events | Write |
| Attendance, inventory | Only whether they themselves checked in | At their events | Yes |
| Roles | No | No | Yes |

## Decisions

- **Signing up can only give a participant.** The database ignores any role in the sign-up data. Only an admin, or `npm run user:create` with the service-role key, makes staff.
- **The server decides whose data it is.** Portal endpoints take an event, never a participant or registration, and find the caller's own.
- **Same name and email isn't enough to get someone's pass.** An organiser's entry is linked to an account only after its owner opened the link sent to that address. That is why *Confirm email* must be on.
- **No one can act as a participant.** Admins have no view of the portal, on purpose.
- **What people type is shown as text.** Web addresses must be `https://`, and become links that tell the other site nothing about this one.
- **After signing in, people are sent only to pages under `/portal/`**, so a crafted link can't lead them elsewhere.
- **Asking to reset a password says the same thing** whether or not the address has an account. Signing up does say when an address is taken, because people need to know.
- **Changing a password** asks for the current one. After a reset, every session ends.

## The service-role key

It ignores all of the above, so the server uses it for two things: managing accounts, after checking for an admin, and storing a receipt, after checking the caller and the file. It never reaches the browser.

## Left to you

- Raising Supabase's limits lets more people sign up, and more junk accounts too. Turn on its CAPTCHA protection if that happens; the sign-up form would then need the widget.
- How long to keep receipts. They hold personal data, and nothing deletes them automatically.
