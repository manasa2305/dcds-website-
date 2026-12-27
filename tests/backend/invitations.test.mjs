/** Admins sending invitations, which Supabase Auth makes and mails. Every address is made up, and a mailbox on this computer catches everything. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, describe, test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import * as p from "../../src/types/portal.ts";
import { api, direct, eventInput, make, participantInput, person, service } from "./helpers.mjs";

const path = "/api/ops/accounts";
const mailbox = process.env.MAILBOX_URL;
const quiet = { auth: { persistSession: false, autoRefreshToken: false } };
const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
let admin, event;
before(async () => {
  admin = await person("ADMIN");
  event = await make(admin, "/api/events", eventInput({ name: "Invite & Capture <2027>" }));
});

const provision = async (rows, options = { invite: true }) => (await admin.api("POST", path, { rows, ...options }, p.accountResultSchema.array())).data;
/** Registered, with an account and no password. */
const invitee = async (over) => {
  const input = participantInput(over);
  await make(admin, `/api/events/${event.id}/participants`, input);
  const row = { name: input.name, email: input.email, registrationNumber: input.registrationNumber };
  const [made] = await provision([row]);
  assert.deepEqual([made.outcome, made.temporaryPassword], ["CREATED", undefined]);
  return { ...row, id: (await entry(row.email)).participantId };
};
const entry = async (email) => (await admin.api("GET", path, undefined, p.participantAccountSchema.array())).data.find((a) => a.email === email);
const statusOf = async (who) => (await entry(who.email)).invitation?.status ?? null;
const queue = async (people, again = false) => (await admin.api("POST", `${path}/invitations`, { participantIds: people.map((x) => x.id), again })).data.queued;
/** As the page does: until nobody is waiting. */
const sendAll = async () => {
  const total = { sent: 0, failed: 0 };
  for (;;) {
    const { status, data, json } = await admin.api("POST", `${path}/invitations/send`, {}, p.sendReportSchema);
    assert.equal(status, 200, JSON.stringify(json));
    total.sent += data.sent;
    total.failed += data.failed;
    if (data.problem || !data.waiting) return { ...total, problem: data.problem };
    if (!data.sent && !data.failed) await new Promise((done) => setTimeout(done, 1000));
  }
};
const mailsTo = async (email) => {
  const { messages } = await (await fetch(`${mailbox}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
  return Promise.all(messages.map(async ({ ID }) => (await fetch(`${mailbox}/api/v1/message/${ID}`)).json()));
};
const linkIn = (mail) => mail.HTML.match(/href="([^"]+\/verify\?[^"]+)"/)[1].replaceAll("&amp;", "&");
/** Opens a link as a browser would, up to the page it leads to. */
const openLink = async (link) => {
  const to = new URL((await fetch(link, { redirect: "manual" })).headers.get("location"));
  return { page: to.origin + to.pathname, ...Object.fromEntries(new URLSearchParams(to.hash.slice(1))) };
};
const choose = async (session, password) => {
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, quiet);
  assert.ifError((await client.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token })).error);
  return client.auth.updateUser({ password });
};
const signIn = (email, password) => direct().auth.signInWithPassword({ email, password });
const set = async (who, values) => assert.ifError((await service.from("account_invitations").update(values).eq("participant_id", who.id)).error);

describe("invitations", { concurrency: false }, () => {
  test("only admins may queue, send or look", async () => {
    const who = await invitee();
    const [staff, participant] = await Promise.all([person("STAFF"), person("PARTICIPANT")]);
    for (const [method, address, body] of [["GET", `${path}/invitations`], ["POST", `${path}/invitations`, { participantIds: [who.id] }], ["POST", `${path}/invitations/send`, {}]]) {
      assert.equal((await api()(method, address, body)).status, 401);
      for (const caller of [staff, participant]) assert.equal((await caller.api(method, address, body)).status, 403);
    }
    for (const caller of [staff, participant]) {
      assert.deepEqual((await caller.db.from("account_invitations").select("*")).data, []);
      assert.equal((await caller.db.rpc("queue_account_invitations", { p_participant_ids: [who.id] })).error?.hint, "FORBIDDEN");
    }
    for (const db of [admin.db, staff.db, direct()]) for (const [name, args] of [["claim_account_invitations", { p_limit: 5, p_per_minute: 5 }], ["finish_account_invitation", { p_participant_id: who.id }]])
      assert.equal((await db.rpc(name, args)).error?.code, "42501", name);
    assert.ok((await admin.db.from("account_invitations").insert({ participant_id: who.id })).error, "not even an admin writes to it directly");
    assert.deepEqual((await admin.api("GET", `${path}/invitations`, undefined, p.invitationSetupSchema)).data, { ready: true, testing: false });
  });

  test("creating accounts emails nobody; then from the email to the dashboard", async () => {
    const who = await invitee({ name: `Asha <b>"Rao"</b> ${randomUUID().slice(0, 6)}` });
    assert.deepEqual([(await entry(who.email)).status, await statusOf(who)], ["TEMPORARY", null]);
    assert.equal((await mailsTo(who.email)).length, 0);

    assert.equal(await queue([who]), 1);
    assert.equal(await statusOf(who), "PENDING");
    assert.equal((await mailsTo(who.email)).length, 0, "queueing sends nothing either");
    assert.equal((await sendAll()).problem, null);
    assert.equal(await statusOf(who), "SENT");

    const [mail] = await mailsTo(who.email);
    assert.equal(mail.Subject, "Set up your DSCS Events account");
    assert.ok(mail.HTML.includes(who.registrationNumber) && mail.HTML.includes(who.email) && mail.HTML.includes("Invite &amp; Capture &lt;2027&gt;"));
    assert.ok(mail.HTML.includes("Asha &lt;b&gt;") && !mail.HTML.includes("Asha <b>"), "a name can't add HTML");
    assert.ok(!/<no value>|\{\{/.test(mail.HTML));

    // The account is the participant's own, and has the least role.
    const { data: profile } = await service.from("profiles").select("id, role").eq("email", who.email).single();
    const { data: linked } = await service.from("participants").select("user_id").eq("id", who.id).single();
    assert.deepEqual([linked.user_id, profile.role], [profile.id, "PARTICIPANT"]);
    const { data: { user } } = await service.auth.admin.getUserById(profile.id);
    assert.deepEqual([user.user_metadata.full_name, user.user_metadata.registration_id, user.app_metadata.role, user.app_metadata.participant_id], [who.name, who.registrationNumber, "PARTICIPANT", who.id]);

    const session = await openLink(linkIn(mail));
    assert.equal(session.page, "https://events.example.com/portal/accept-invite");
    assert.equal(await statusOf(who), "SENT", "opening the link isn't accepting");
    assert.equal((await api(session.access_token)("GET", "/api/portal/me")).code, "PASSWORD_CHANGE_REQUIRED");
    assert.ifError((await choose(session, "my-own-password-1")).error);
    assert.equal(await statusOf(who), "ACCEPTED");

    const { data, error } = await signIn(who.email, "my-own-password-1");
    assert.ifError(error);
    const mine = await api(data.session.access_token)("GET", "/api/portal/my-events", undefined, p.myEventSchema.array());
    assert.equal(mine.status, 200);
    // A used link opens nothing, and someone with a password isn't invited again.
    assert.match((await openLink(linkIn(mail))).error_code, /otp_expired/);
    assert.equal(await queue([who], true), 0);
  });

  test("nobody is emailed twice by accident", async () => {
    const people = await Promise.all(Array.from({ length: 6 }, () => invitee()));
    await Promise.all([queue(people), queue(people), queue([...people, ...people])]);
    await Promise.all([sendAll(), sendAll(), sendAll()]);
    for (const who of people) assert.equal((await mailsTo(who.email)).length, 1);
    assert.equal(await queue(people), 0, "already sent");
    assert.equal(await queue(people, true), 0, "again, but too soon");
    assert.equal((await provision(people.map(({ name, email, registrationNumber }) => ({ name, email, registrationNumber })))).filter((r) => r.outcome === "DUPLICATE").length, 6);
  });

  test("sending again ends the old link and makes no second account", async () => {
    const who = await invitee();
    await queue([who]);
    await sendAll();
    const [first] = await mailsTo(who.email);
    await set(who, { sent_at: ago(6) });
    assert.equal(await queue([who]), 0, "only when asked for");
    assert.equal(await queue([who], true), 1);
    await sendAll();
    const mails = await mailsTo(who.email);
    assert.equal(mails.length, 2);
    assert.ok((await openLink(linkIn(first))).error_code);
    const session = await openLink(linkIn(mails.find((m) => m.ID !== first.ID)));
    assert.ok(session.access_token);
    assert.equal((await service.from("profiles").select("id").eq("email", who.email)).data.length, 1);

    // Opened, or used up by a mail scanner, but no password chosen: the next one still gets them in.
    await set(who, { sent_at: ago(6) });
    await queue([who], true);
    await sendAll();
    const last = (await mailsTo(who.email)).find((m) => m.Subject === "Choose your DSCS Events password");
    const again = await openLink(linkIn(last));
    assert.equal(again.page, "https://events.example.com/portal/accept-invite");
    assert.ifError((await choose(again, "my-own-password-2")).error);
    assert.equal(await statusOf(who), "ACCEPTED");
  });

  test("someone whose link expired gets a new one by themselves", async () => {
    const who = await invitee();
    await queue([who]);
    await sendAll();
    assert.ifError((await direct().auth.resetPasswordForEmail(who.email, { redirectTo: "https://events.example.com/portal/reset-password" })).error);
    const mail = (await mailsTo(who.email)).find((m) => m.Subject === "Choose your DSCS Events password");
    assert.ifError((await choose(await openLink(linkIn(mail)), "my-own-password-3")).error);
    assert.ifError((await signIn(who.email, "my-own-password-3")).error);
  });

  test("one that fails says so, holds nobody else up, and can be tried again", async () => {
    const [bad, good] = [await invitee(), await invitee()];
    const { data: { user_id: id } } = await service.from("participants").select("user_id").eq("id", bad.id).single();
    // Supabase refuses this address, and the account itself stays.
    await service.from("profiles").update({ email: "not an address" }).eq("id", id);
    await queue([bad, good]);
    assert.deepEqual(await sendAll(), { sent: 1, failed: 1, problem: null });
    const { data: row } = await service.from("account_invitations").select("*").eq("participant_id", bad.id).single();
    assert.deepEqual([row.status, row.attempts, Boolean(row.error_message)], ["FAILED", 1, true]);
    await service.from("profiles").update({ email: bad.email }).eq("id", id);
    assert.equal(await statusOf(bad), "FAILED");
    assert.equal(await queue([bad]), 1);
    assert.equal((await sendAll()).sent, 1);
    assert.equal((await mailsTo(bad.email)).length, 1);
  });

  test("one that was cut short waits for an admin, and is not sent again by itself", async () => {
    const who = await invitee();
    await queue([who]);
    await set(who, { status: "SENDING", attempted_at: ago(6) });
    assert.equal(await statusOf(who), "FAILED");
    await sendAll();
    assert.equal((await mailsTo(who.email)).length, 0);
    assert.equal(await queue([who]), 1);
    await sendAll();
    assert.equal((await mailsTo(who.email)).length, 1);
  });

  test("never more than the limit in a minute, and what is put back keeps its place", async () => {
    const people = await Promise.all(Array.from({ length: 4 }, () => invitee()));
    await queue(people);
    const { count } = await service.from("account_invitations").select("*", { count: "exact", head: true }).gt("attempted_at", ago(1));
    const claim = async (limit) => (await service.rpc("claim_account_invitations", { p_limit: 10, p_per_minute: limit })).data;
    assert.equal((await claim(count)).length, 0);
    const [one, two, ...rest] = await claim(count + 2);
    assert.ok(one && two && !rest.length);
    await service.rpc("finish_account_invitation", { p_participant_id: one.participant_id, p_error: "Limit", p_again: true });
    await service.rpc("finish_account_invitation", { p_participant_id: two.participant_id, p_error: "Limit", p_again: true });
    assert.equal((await sendAll()).sent, 4);
    for (const who of people) assert.equal((await mailsTo(who.email)).length, 1);
  });

  test("a temporary password still works for someone who was invited", async () => {
    const who = await invitee();
    const { data } = await admin.api("POST", `${path}/${who.id}/password`, {}, p.accountResultSchema);
    const { data: { session }, error } = await signIn(who.email, data.temporaryPassword);
    assert.ifError(error);
    assert.equal((await api(session.access_token)("GET", "/api/portal/me")).code, "PASSWORD_CHANGE_REQUIRED");
    assert.equal((await admin.api("POST", path, { rows: [who], invite: true, renew: true })).status, 422);
  });
});
