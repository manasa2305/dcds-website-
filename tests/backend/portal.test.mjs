import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, describe, test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import * as p from "../../src/types/portal.ts";
import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import Papa from "papaparse";
import { api, assign, direct, eventInput, files, goodieInput, linkFor, make, participant, participantInput, person, service, tally, upload, world } from "./helpers.mjs";

const day = 86_400_000;
const from = (ms) => new Date(Date.now() + ms).toISOString();

/** An event that is open in the portal. */
async function open(admin, settings = {}, event = {}) {
  const made = await make(admin, "/api/events", eventInput({ status: "UPCOMING", ...event }));
  const saved = await admin.api("PATCH", `/api/ops/events/${made.id}/portal`, { isPublished: true, portalStatus: "REGISTRATION_OPEN", ...settings }, p.portalSettingsSchema);
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  return { ...made, path: `/api/portal/events/${made.id}`, ops: `/api/ops/events/${made.id}` };
}
/** As organisers do it: they add the person to the event, from the list VIT's site gives them. */
const register = async (who, event, over) => {
  await make(w.admin, `/api/events/${event.id}/participants`, participantInput({ name: who.name, email: who.email, ...over }));
  const answer = await who.api("GET", `${event.path}/registration`, undefined, p.registrationSchema);
  assert.equal(answer.status, 200, JSON.stringify(answer.json));
  return answer.data;
};
const pass = (who, event) => who.api("GET", `${event.path}/pass`, undefined, p.passSchema);
const refused = (answer, status, code, words) => {
  assert.equal(answer.status, status, JSON.stringify(answer.json));
  assert.equal(answer.code, code);
  if (words) assert.match(answer.json.error.message, words);
};
const noticesOf = async (who) => (await who.api("GET", "/api/portal/notifications", undefined, p.notificationsSchema)).data;

const newClient = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const signedIn = async ({ email, password }) => {
  const client = newClient();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  assert.ifError(error);
  return { client, token: data.session.access_token };
};

let w, asha, bala, paid;
before(async () => {
  w = await world();
  [asha, bala] = await Promise.all([participant({ name: "Asha Rao" }), participant({ name: "Bala Iyer" })]);
  paid = await open(w.admin, { registrationFee: 250.5, paymentUpiId: "test@bank", paymentInstructions: "Pay and keep the receipt." }, { name: "Paid Night" });
});

describe("participant accounts", () => {
  test("nobody can make an account", async () => {
    const made = await direct().auth.signUp({ email: `${randomUUID()}@example.com`, password: "password-123", options: { data: { full_name: "Mallory", role: "ADMIN" } } });
    assert.equal(made.error?.code, "signup_disabled");
    assert.equal((await fetch(`${process.env.API_URL}/api/portal/signup`, { method: "POST", body: "{}" })).status, 404);
  });

  test("an account that the organisers didn't link opens nothing, even if Supabase were set to allow signing up", async () => {
    const stranger = await person("PARTICIPANT", "Asha Rao");
    for (const path of ["me", "dashboard", "my-events", "notifications", `events/${paid.id}`]) refused(await stranger.api("GET", `/api/portal/${path}`), 403, "FORBIDDEN", /isn't linked/);
    for (const view of ["portal_events", "my_registrations", "participants", "event_registrations", "event_milestones", "announcements"]) assert.deepEqual((await stranger.db.from(view).select("*")).data, [], view);
    assert.equal((await stranger.db.rpc("portal_me")).error?.hint, "FORBIDDEN");
  });

  test("a temporary password opens nothing until it is replaced", async () => {
    const who = await participant({ temporary: true });
    const event = await open(w.admin);
    await make(w.admin, `/api/events/${event.id}/participants`, participantInput({ name: who.name, email: who.email }));
    for (const path of ["me", "my-events", "dashboard"]) refused(await who.api("GET", `/api/portal/${path}`), 403, "PASSWORD_CHANGE_REQUIRED");
    assert.deepEqual((await who.db.from("my_registrations").select("*")).data, []);
    assert.equal((await who.db.rpc("portal_me")).error?.hint, "PASSWORD_CHANGE_REQUIRED");
    assert.equal((await who.db.from("profiles").update({ must_change_password: false }).eq("id", who.id)).error?.code, "42501");

    const { client } = await signedIn(who);
    assert.equal((await client.auth.updateUser({ password: who.password })).error?.code, "same_password");
    await client.auth.updateUser({ data: { full_name: "Changed" } });
    refused(await who.api("GET", "/api/portal/me"), 403, "PASSWORD_CHANGE_REQUIRED");
    assert.ifError((await client.auth.updateUser({ password: "my-own-password-1" })).error);
    const token = (await client.auth.getSession()).data.session.access_token;
    assert.deepEqual((await api(token)("GET", "/api/portal/my-events", undefined, p.myEventSchema.array())).data.map((row) => row.event.id), [event.id]);
  });

  test("only the service role links accounts, and only to the right person", async () => {
    const other = await participant();
    const listed = await make(w.admin, `/api/events/${(await open(w.admin)).id}/participants`, participantInput());
    const { data: { participant_id } } = await service.from("event_registrations").select("participant_id").eq("id", listed.id).single();
    const record = { id: participant_id };
    const link = (db, participantId, userId) => db.rpc("provision_participant", { p_participant_id: participantId, p_user_id: userId, p_temporary: false });
    for (const db of [asha.db, w.admin.db, direct()]) assert.equal((await link(db, record.id, asha.id)).error?.code, "42501");
    assert.match((await link(service, record.id, asha.id)).error.message, /email isn't/);
    assert.equal((await link(service, record.id, w.admin.id)).error.hint, "FORBIDDEN");
    const { data: ashas } = await service.from("participants").select("id").eq("user_id", asha.id).single();
    assert.equal((await link(service, ashas.id, other.id)).error.hint, "DUPLICATE");
  });

  test("a forgotten password can be replaced with the link in the email", async () => {
    const who = await participant();
    await fetch(`${process.env.MAILBOX_URL}/api/v1/messages`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.ifError((await direct().auth.resetPasswordForEmail(who.email, { redirectTo: "http://localhost:3000/portal/reset-password" })).error);
    const landed = (await fetch(await linkFor(who.email), { redirect: "manual" })).headers.get("location");
    assert.match(landed, /^http:\/\/localhost:3000\/portal\/reset-password#/);
    const token = new URLSearchParams(new URL(landed).hash.slice(1));
    const client = newClient();
    await client.auth.setSession({ access_token: token.get("access_token"), refresh_token: token.get("refresh_token") });
    assert.ifError((await client.auth.updateUser({ password: "a-new-password-1" })).error);
    assert.ok((await direct().auth.signInWithPassword(who)).error);
    assert.ifError((await direct().auth.signInWithPassword({ email: who.email, password: "a-new-password-1" })).error);
  });

  test("participants change only their phone number", async () => {
    const who = await participant();
    const saved = await who.api("PATCH", "/api/portal/me", { phone: "+91 90000 00000", name: "Asha Rao", college: "Other", studentNumber: "21BCE0001", role: "ADMIN", email: asha.email, id: asha.id }, p.profileSchema);
    assert.deepEqual([saved.data.phone, saved.data.name, saved.data.college, saved.data.studentNumber, saved.data.email], ["+91 90000 00000", who.name, "Test College", "", who.email]);
    assert.ifError((await who.db.rpc("update_my_profile", { p_input: { name: "Asha Rao", student_number: "x", studentNumber: "x", college: "x" } })).error);
    assert.deepEqual([(await who.api("GET", "/api/portal/me")).data.name, (await who.api("GET", "/api/portal/me")).data.studentNumber], [who.name, ""]);
    refused(await who.api("PATCH", "/api/portal/me", { phone: "x" }), 422, "VALIDATION_ERROR");
  });
});

describe("handing out accounts", () => {
  const run = async (...args) => {
    const out = mkdtempSync(join(tmpdir(), "logins-"));
    try {
      const { stdout } = await promisify(execFile)(process.execPath, ["scripts/participant-accounts.mjs", "--out", out, ...args], { env: process.env });
      const files = readdirSync(out);
      return { stdout, logins: files.length ? Papa.parse(readFileSync(join(out, files[0]), "utf8").replace(/^\uFEFF/, "").trim(), { header: true }).data : [] };
    } finally {
      rmSync(out, { recursive: true });
    }
  };

  test("everyone imported gets a login of their own, once, and sees their registration", async () => {
    const event = await open(w.admin);
    const shared = `${randomUUID()}@example.com`;
    const [one, two, a, b, organiser] = [participantInput(), participantInput(), participantInput({ email: shared }), participantInput({ email: shared }), participantInput({ email: w.staff.email })];
    // A stranger got hold of the address before its owner did.
    const squatter = await person("PARTICIPANT");
    two.email = squatter.email;
    const { data } = await w.admin.api("POST", `/api/events/${event.id}/participants/import`, { participants: [{ ...one, teamName: "Null Pointers" }, { ...two, teamName: "null pointers" }, a, b, organiser] });
    assert.equal(data.imported, 5);

    assert.match((await run("--event", event.id, "--dry-run")).stdout, /^2 people would/);
    const { stdout, logins } = await run("--event", event.id);
    assert.deepEqual(logins.map((l) => l.email).sort(), [one.email, two.email].sort());
    assert.match(stdout, /3 left out/);
    assert.ok(!logins.some((l) => stdout.includes(l.temporary_password)), "passwords aren't printed");
    refused(await squatter.api("GET", "/api/portal/me"), 401, "UNAUTHENTICATED");

    const login = logins.find((l) => l.email === one.email);
    const { client, token } = await signedIn({ email: login.email, password: login.temporary_password });
    refused(await api(token)("GET", "/api/portal/my-events"), 403, "PASSWORD_CHANGE_REQUIRED");
    assert.ifError((await client.auth.updateUser({ password: "my-own-password-1" })).error);
    const { data: mine } = await api(token)("GET", "/api/portal/my-events", undefined, p.myEventSchema.array());
    assert.deepEqual(mine.map(({ event: e, registration: r }) => [e.id, r.registrationNumber, r.fullName, r.registrationData.teamName, r.teamMates]), [[event.id, one.registrationNumber, one.name, "Null Pointers", [two.name]]]);

    // Again: nobody new, and nobody's password touched.
    assert.deepEqual((await run("--event", event.id)).logins, []);
    assert.ifError((await direct().auth.signInWithPassword({ email: one.email, password: "my-own-password-1" })).error);

    // Imported into a second event: it appears without another account, and the person is told.
    const second = await open(w.admin);
    await make(w.admin, `/api/events/${second.id}/participants`, participantInput({ name: one.name, email: one.email }));
    assert.equal((await api(token)("GET", "/api/portal/my-events")).data.length, 2);
    assert.ok((await noticesOf({ api: api(token) })).notifications.some((n) => n.title === "Event added" && n.eventId === second.id));

    const [reset] = (await run("--reset", one.email.toUpperCase())).logins;
    assert.ok((await direct().auth.signInWithPassword({ email: one.email, password: "my-own-password-1" })).error);
    refused(await api(token)("GET", "/api/portal/me"), 401, "UNAUTHENTICATED");
    refused(await api((await signedIn({ email: one.email, password: reset.temporary_password })).token)("GET", "/api/portal/me"), 403, "PASSWORD_CHANGE_REQUIRED");
  });

  test("an old account that signed up is linked only when its email was proven", async () => {
    // Accounts like this can't be made any more, so the database's owner makes one.
    const sql = (text) => execFileSync("docker", ["exec", "-i", "-e", `PGPASSWORD=${process.env.DB_PASSWORD}`, process.env.DB_CONTAINER, "psql", "-h", "127.0.0.1", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q"], { input: text });
    const [proven, doubtful] = await Promise.all([person("PARTICIPANT", "Old Hand"), person("PARTICIPANT", "Someone Else")]);
    for (const who of [proven, doubtful]) sql(`insert into public.participants (full_name, email, user_id, from_account) values ('${who.name}', '${who.email}', '${who.id}', true);`);
    sql(`update auth.users set confirmation_sent_at = email_confirmed_at where id = '${proven.id}';`);
    const event = await open(w.admin);
    for (const who of [proven, doubtful]) await make(w.admin, `/api/events/${event.id}/participants`, participantInput({ name: who.name, email: who.email }));
    const { stdout, logins } = await run("--event", event.id);
    assert.deepEqual(logins.map((l) => [l.email, l.temporary_password]), [[proven.email, ""]]);
    assert.match(stdout, /Someone Else.*already belongs to another participant/);
    assert.deepEqual((await proven.api("GET", "/api/portal/my-events")).data.map((row) => row.event.id), [event.id]);
    assert.deepEqual((await doubtful.api("GET", "/api/portal/my-events")).data, []);
  });
});

test("an import finds someone who registered from their own account by the details they gave then", async () => {
  const who = await participant({ name: "Early Bird" });
  const event = await open(w.admin);
  const row = { name: "Early Bird", email: who.email };
  const mine = await make(w.admin, `/api/events/${event.id}/participants`, participantInput(row));
  const { data } = await service.from("event_registrations").select("participant_id").eq("id", mine.id).single();
  assert.ifError((await service.from("event_registrations").update({ registration_data: { name: "Early Bird", email: who.email } }).eq("id", mine.id)).error);
  assert.ifError((await service.from("participants").update({ full_name: "Changed Since" }).eq("id", data.participant_id)).error);
  const answer = await w.admin.api("POST", `/api/events/${event.id}/participants/import`, { participants: [participantInput({ ...row, name: " early  BIRD " }), participantInput()] });
  assert.deepEqual([answer.data.imported, answer.data.skipped.map((r) => [r.row, r.code])], [1, [[1, "DUPLICATE"]]]);
  assert.ok(answer.data.skipped[0].reason.endsWith(`as ${mine.code}.`));
});

describe("what anyone can see", () => {
  test("published events and what is released about them, without an account", async () => {
    const event = await open(w.admin, { registrationFee: 100, paymentUpiId: "secret@bank", paymentInstructions: "Secret way to pay", objectives: "Learn" });
    const hidden = await open(w.admin, { isPublished: false });
    const draft = await open(w.admin, {}, { status: "DRAFT" });
    const add = (kind, body) => make(w.admin, `${event.ops}/content/${kind}`, body);
    await register(asha, event);
    await add("schedule", { title: "Opening", startAt: "2027-01-20T10:00", category: "CEREMONY", notes: "Door code 4821", isPublished: true });
    await add("schedule", { title: "Unfinished", startAt: "2027-01-20T11:00", category: "OTHER" });
    await add("rules", { title: "Be fair", content: "Really.", isPublished: true });
    await add("milestones", { title: "Kick-off", milestoneType: "CTF_START", startAt: from(day), isPublished: true });
    for (const visibility of ["PUBLIC", "REGISTERED", "CONFIRMED"]) await add("resources", { title: visibility, resourceType: "LINK", resourceUrl: "https://example.com/x", visibility, isPublished: true });
    const told = {};
    for (const visibility of ["PUBLIC", "EVENT", "REGISTERED", "INTERNAL"]) {
      const { id } = await make(w.admin, "/api/ops/announcements", { eventId: event.id, title: visibility, content: "x", category: "GENERAL", priority: "NORMAL", visibility });
      await w.admin.api("POST", `/api/ops/announcements/${id}/publish`, {});
      told[visibility] = id;
    }
    // The answer is the same for everyone, so signing in can't add something private to a public page.
    const pages = await Promise.all([api(), asha.api, w.admin.api, api("not-a-token")].map((get) => get("GET", `/api/public/events/${event.id}`, undefined, p.publicEventPageSchema)));
    for (const page of pages) assert.deepEqual(page.data, pages[0].data);
    const { data } = pages[0];
    assert.deepEqual([data.schedule.map((s) => [s.title, s.notes]), data.rules.map((x) => x.title), data.milestones.map((m) => [m.title, m.state]), data.resources.map((x) => x.title), data.announcements.map((x) => x.title).sort()],
      [[["Opening", null]], ["Be fair"], [["Kick-off", "UPCOMING"]], ["PUBLIC"], ["EVENT", "PUBLIC"]]);
    for (const secret of ["secret@bank", "Secret way", "Door code", asha.email, "Asha", w.admin.name]) assert.ok(!JSON.stringify(data).includes(secret), secret);

    const { data: list } = await api()("GET", "/api/public/events", undefined, p.publicEventsSchema);
    const ids = list.events.map((e) => e.id);
    assert.ok(ids.includes(event.id));
    for (const other of [hidden, draft, w.event]) {
      assert.ok(!ids.includes(other.id));
      refused(await api()("GET", `/api/public/events/${other.id}`), 404, "NOT_FOUND");
    }
    refused(await api()("GET", "/api/public/events/nonsense"), 404, "NOT_FOUND");
  });

  test("the public key alone reads no table, view or private function", async () => {
    const db = direct();
    for (const name of ["profiles", "participants", "event_registrations", "events", "event_portal_settings", "payment_submissions", "announcements", "notifications", "event_schedule", "event_resources", "attendance", "goodies", "audit_logs",
      "portal_events", "my_registrations", "registration_details", "payment_details", "announcement_details"]) assert.equal((await db.from(name).select("*").limit(1)).error?.code, "42501", name);
    for (const name of ["portal_access", "portal_me", "deliver_announcements"]) assert.equal((await db.rpc(name)).error?.code, "42501", name);
  });

  test("the pages open without signing in", async () => {
    const page = (path) => fetch(process.env.API_URL + path, { redirect: "manual" });
    for (const path of ["/", `/portal/events/${paid.id}`, "/portal/login", "/portal/forgot-password", "/portal/reset-password", "/ops/login"]) assert.equal((await page(path)).status, 200, path);
    assert.equal((await page("/portal/events")).headers.get("location"), "/");
    for (const path of ["dashboard", "my-events", `my-events/${paid.id}`, "announcements", "profile", "notifications", `events/${paid.id}/payment`]) assert.match((await page(`/portal/${path}`)).headers.get("location"), /\/portal\/login\?next=/, path);
    for (const path of ["dashboard", "participants", "attendance", "goodies", "reports", "settings"]) assert.match((await page(`/ops/${path}`)).headers.get("location"), /\/ops\/login$/, path);
  });
});

describe("who may go where", () => {
  const own = () => [
    ["GET", "/api/portal/me"], ["PATCH", "/api/portal/me", { phone: "+91 98765 43210" }], ["GET", "/api/portal/dashboard"], ["GET", "/api/portal/my-events"], ["GET", paid.path],
    ["GET", `${paid.path}/registration`], ["GET", `${paid.path}/payment`], ["POST", `${paid.path}/payment/receipt`, {}], ["POST", `${paid.path}/payment/resubmit`, {}],
    ["GET", `${paid.path}/milestones`], ["GET", `${paid.path}/schedule`], ["GET", `${paid.path}/resources`], ["GET", `${paid.path}/rules`], ["GET", `/api/portal/payments/${randomUUID()}/receipt`],
    ["GET", "/api/portal/announcements"], ["GET", `/api/portal/announcements/${randomUUID()}`], ["POST", `/api/portal/announcements/${randomUUID()}/read`],
    ["GET", "/api/portal/notifications"], ["POST", "/api/portal/notifications/read"], ["PATCH", `/api/portal/notifications/${randomUUID()}/read`],
  ];
  const adminOnly = (e = w.event.id) => [
    ["GET", "/api/ops/payments"], ["GET", `/api/ops/payments/${randomUUID()}`], ["POST", `/api/ops/payments/${randomUUID()}/approve`], ["POST", `/api/ops/payments/${randomUUID()}/reject`, { reason: "No" }],
    ["PATCH", `/api/ops/events/${e}/portal`, { isPublished: true }], ["POST", `/api/ops/events/${e}/content/rules`, { title: "T", content: "C" }], ["PATCH", `/api/ops/events/${e}/content/rules`, { ids: [randomUUID()] }],
    ["PATCH", `/api/ops/events/${e}/content/rules/${randomUUID()}`, { title: "T" }], ["DELETE", `/api/ops/events/${e}/content/rules/${randomUUID()}`],
  ];

  test("nobody gets in without signing in, and organisers have no way to act as a participant", async () => {
    for (const [method, path, body] of [...own(), ...adminOnly(), ["GET", "/api/ops/announcements"]]) refused(await api()(method, path, body), 401, "UNAUTHENTICATED");
    for (const who of [w.admin, w.staff]) for (const [method, path, body] of own()) refused(await who.api(method, path, body), 403, "FORBIDDEN");
  });

  test("participants are refused by every admin and staff endpoint", async () => {
    const b = w.base;
    for (const [method, path, body] of [
      ...adminOnly(), ["GET", `/api/ops/events/${w.event.id}/portal`], ["GET", `/api/ops/events/${w.event.id}/content/rules`],
      ["GET", "/api/ops/announcements"], ["POST", "/api/ops/announcements", { title: "T", content: "C", category: "GENERAL", priority: "NORMAL", visibility: "PUBLIC" }],
      ["GET", "/api/session"], ["GET", "/api/events"], ["POST", "/api/events", eventInput()], ["GET", b], ["PATCH", b, { venue: "x" }], ["GET", `${b}/participants`], ["POST", `${b}/participants`, participantInput()],
      ["GET", `${b}/attendance`], ["POST", `${b}/attendance/check-in`, { registrationId: randomUUID() }], ["POST", `${b}/attendance/scan`, { qrToken: "x" }], ["GET", `${b}/goodies`], ["POST", `${b}/goodies`, goodieInput()],
      ["GET", `${b}/distributions`], ["GET", `${b}/reports`], ["GET", "/api/dashboard/stats"], ["GET", "/api/staff"], ["GET", "/api/audit-logs"],
    ]) refused(await asha.api(method, path, body), 403, "FORBIDDEN");
  });

  test("staff are refused what only admins may do", async () => {
    for (const [method, path, body] of adminOnly()) refused(await w.staff.api(method, path, body), 403, "FORBIDDEN");
  });

  test("the database refuses participants who skip the API", async () => {
    for (const table of ["profiles", "participants", "event_registrations", "payment_submissions", "announcements", "notifications", "event_portal_settings", "event_milestones", "attendance", "goodies", "announcement_reads"]) {
      assert.equal((await asha.db.from(table).insert({})).error?.code, "42501", `insert into ${table}`);
      assert.equal((await asha.db.from(table).delete().not(table === "event_portal_settings" ? "event_id" : "id", "is", null)).error?.code, "42501", `delete from ${table}`);
    }
    assert.equal((await asha.db.from("profiles").update({ role: "ADMIN" }).eq("id", asha.id)).error?.code, "42501");
    assert.equal((await asha.db.from("event_registrations").update({ payment_status: "APPROVED" }).neq("id", randomUUID())).error?.code, "42501");
    for (const [name, args] of [
      ["set_staff", { p_user_id: asha.id, p_name: "A", p_role: "ADMIN", p_event_ids: [] }], ["review_payment", { p_payment_id: randomUUID(), p_approve: true }],
      ["check_in", { p_event_id: paid.id, p_registration_id: randomUUID() }], ["save_portal_settings", { p_event_id: paid.id, p_input: { registration_fee: 0 } }],
      ["save_announcement", { p_id: null, p_input: { title: "x", content: "x", visibility: "PUBLIC" } }], ["set_announcer", { p_user_id: asha.id, p_event_ids: [paid.id] }],
      ["save_event_content", { p_event_id: paid.id, p_kind: "rules", p_id: null, p_input: { title: "x", content: "x" } }],
    ]) assert.equal((await asha.db.rpc(name, args)).error?.hint, "FORBIDDEN", name);
    for (const table of ["goodies", "goodie_issues", "event_staff", "inventory_movements", "audit_logs"]) assert.deepEqual((await asha.db.from(table).select("*")).data, [], table);
    assert.deepEqual((await asha.db.from("profiles").select("id")).data, [{ id: asha.id }]);
    for (const view of ["portal_events", "my_registrations", "payment_details", "announcement_details", "notifications", "event_schedule"]) assert.ok((await direct().from(view).select("*")).error, `${view} signed out`);
  });

  test("participants don't show up among the staff", async () => {
    const { data } = await w.admin.api("GET", "/api/staff");
    assert.ok(!data.some((row) => row.id === asha.id));
    refused(await w.admin.api("PATCH", `/api/staff/${asha.id}`, { name: "A", email: asha.email, role: "ADMIN", assignedEventIds: [] }), 404, "NOT_FOUND");
  });
});

describe("registrations", () => {
  test("a participant can't register themselves, here or directly", async () => {
    const event = await open(w.admin);
    assert.equal((await fetch(`${process.env.API_URL}${event.path}/register`, { method: "POST", headers: { Authorization: `Bearer ${asha.token}` }, body: "{}" })).status, 404);
    assert.equal((await asha.db.rpc("register_for_event", { p_event_id: event.id, p_input: { name: "Asha Rao" } })).error?.code, "42501");
    assert.equal((await asha.api("GET", `${event.path}/registration`)).data, null);
    refused(await asha.api("GET", "/api/portal/events/nonsense"), 404, "NOT_FOUND");
  });

  test("an imported registration shows its VIT number and a pass that works at the door", async () => {
    const event = await open(w.admin, {}, { status: "LIVE" });
    const mine = await register(asha, event, { registrationNumber: "VIT-7781" });
    assert.deepEqual([mine.registrationStatus, mine.paymentStatus, mine.registrationNumber, mine.fullName], ["CONFIRMED", "NOT_REQUIRED", "VIT-7781", "Asha Rao"]);
    const { data: own } = await asha.api("GET", "/api/portal/my-events", undefined, p.myEventSchema.array());
    assert.ok(own.some((row) => row.registration.id === mine.id));
    assert.equal((await bala.api("GET", `${event.path}/registration`)).data, null);
    assert.ok(!(await bala.api("GET", "/api/portal/my-events")).data.some((row) => row.event.id === event.id));
    assert.deepEqual((await bala.db.from("my_registrations").select("*").eq("id", mine.id)).data, []);

    const scanned = await w.admin.api("POST", `/api/events/${event.id}/attendance/scan`, { qrToken: (await pass(asha, event)).data.code });
    assert.deepEqual([scanned.data.outcome, scanned.data.participant.name], ["CHECKED_IN", "Asha Rao"]);
    assert.ok((await asha.api("GET", `${event.path}/registration`)).data.checkedInAt);
    const item = await make(w.admin, `/api/events/${event.id}/goodies`, goodieInput());
    assert.equal((await w.admin.api("POST", `/api/events/${event.id}/goodies/issue`, { participantId: mine.id, goodieId: item.id, quantity: 1 })).status, 201);
  });

  test("a cancelled one keeps its place in the list, without a pass", async () => {
    const event = await open(w.admin);
    const mine = await register(asha, event);
    await w.admin.api("PATCH", `/api/events/${event.id}/participants/${mine.id}`, { registrationStatus: "CANCELLED" });
    const { data } = await asha.api("GET", `${event.path}/registration`);
    assert.deepEqual([data.registrationStatus, data.ticketReady], ["CANCELLED", false]);
    refused(await pass(asha, event), 404, "NOT_FOUND");
  });

  test("an organiser's correction reaches the participant", async () => {
    const who = await participant();
    const event = await open(w.admin);
    const mine = await register(who, event);
    await w.admin.api("PATCH", `/api/events/${event.id}/participants/${mine.id}`, { name: "Corrected Name", college: "Right College" });
    const { data } = await who.api("GET", "/api/portal/me");
    assert.deepEqual([data.name, data.college], ["Corrected Name", "Right College"]);
    assert.equal((await who.api("GET", `${event.path}/registration`)).data.fullName, "Corrected Name");
  });
});

describe("paying", () => {
  const pay = (who, event, bytes = files.png, options) => upload(who.token, `${event.path}/payment/receipt`, bytes, options);
  const fresh = async () => {
    const event = await open(w.admin, { registrationFee: 100 }, { status: "LIVE" });
    return { event, mine: await register(asha, event) };
  };

  test("from upload to rejection, a new receipt and approval, with the history kept", async () => {
    const { event, mine } = await fresh();
    assert.deepEqual([mine.registrationStatus, mine.paymentStatus, mine.amountDue, mine.ticketReady], ["CONFIRMED", "PENDING", 100, false]);
    refused(await pass(asha, event), 404, "NOT_FOUND", /no ticket/);
    const { data: listed } = await w.admin.api("GET", `/api/ops/payments?eventId=${event.id}`, undefined, p.opsPaymentsSchema);
    assert.deepEqual([listed.awaiting.length, listed.payments.length], [1, 0]);

    // Nor does the table behind the view give the pass away.
    assert.deepEqual((await asha.db.from("event_registrations").select("qr_token")).data, []);

    const first = await pay(asha, event, files.png, { name: "../../my receipt.png", reference: "UPI-1" });
    assert.equal(first.status, 201, JSON.stringify(first.json));
    p.paymentSchema.parse(first.data);
    const [sent] = first.data.submissions;
    assert.deepEqual([sent.status, sent.receiptType, sent.receiptSize, sent.paymentReference, sent.amount], ["PENDING", "image/png", files.png.length, "UPI-1", 100]);

    refused(await w.admin.api("POST", `/api/ops/payments/${sent.id}/reject`, { reason: "  " }), 422, "VALIDATION_ERROR");
    refused(await upload(asha.token, `${event.path}/payment/resubmit`, files.png), 422, "VALIDATION_ERROR", /hasn't been rejected/);
    const rejected = await w.admin.api("POST", `/api/ops/payments/${sent.id}/reject`, { reason: "The amount is cut off" }, p.opsPaymentDetailSchema);
    assert.deepEqual([rejected.data.payment.status, rejected.data.payment.reviewedByName], ["REJECTED", w.admin.name]);
    refused(await w.admin.api("POST", `/api/ops/payments/${sent.id}/approve`), 409, "DUPLICATE");
    const told = await asha.api("GET", `${event.path}/payment`, undefined, p.paymentSchema);
    assert.deepEqual([told.data.registration.paymentStatus, told.data.submissions[0].rejectionReason, told.data.canUpload], ["REJECTED", "The amount is cut off", true]);

    const again = await upload(asha.token, `${event.path}/payment/resubmit`, files.pdf, { name: "receipt.pdf", type: "application/pdf" });
    assert.equal(again.status, 201, JSON.stringify(again.json));
    const [second] = again.data.submissions;
    const approved = await w.admin.api("POST", `/api/ops/payments/${second.id}/approve`, undefined, p.opsPaymentDetailSchema);
    assert.deepEqual(approved.data.history.map((h) => h.status), ["APPROVED", "REJECTED"]);

    const { data: done } = await asha.api("GET", `${event.path}/registration`, undefined, p.registrationSchema);
    assert.deepEqual([done.registrationStatus, done.paymentStatus], ["CONFIRMED", "APPROVED"]);
    assert.ok(done.approvedAt && done.ticketReady);
    refused(await pay(asha, event), 422, "VALIDATION_ERROR", /already approved/);
    assert.equal((await w.admin.api("POST", `/api/events/${event.id}/attendance/scan`, { qrToken: (await pass(asha, event)).data.code })).data.outcome, "CHECKED_IN");

    const { data: log } = await w.admin.api("GET", `/api/audit-logs?eventId=${event.id}`);
    for (const action of ["PAYMENT_SUBMITTED", "PAYMENT_REJECTED", "PAYMENT_APPROVED"]) assert.ok(log.some((row) => row.action === action), action);
    const titles = (await noticesOf(asha)).notifications.filter((n) => n.eventId === event.id).map((n) => n.title).reverse();
    assert.deepEqual(titles, ["Event added", "Receipt received", "Payment not approved", "Receipt received", "Payment approved", "Registration confirmed"]);
  });

  test("the file itself is checked, not its name", async () => {
    const { event } = await fresh();
    const html = Buffer.from("<html><script>alert(1)</script></html>");
    for (const [bytes, options] of [
      [html, { name: "receipt.png", type: "image/png" }], [Buffer.from("MZ not a picture"), { name: "a.pdf", type: "application/pdf" }], [Buffer.alloc(0), {}], [null, {}],
      [Buffer.concat([files.png.subarray(0, 8), Buffer.alloc(3000)]), {}],
    ]) refused(await pay(asha, event, bytes, options), 422, "VALIDATION_ERROR");
    refused(await pay(asha, event, Buffer.concat([files.png, Buffer.alloc(4 * 1024 * 1024)])), 422, "VALIDATION_ERROR", /4 MB/);
    const disguised = await pay(asha, event, files.png, { name: "x.html", type: "text/html" });
    assert.equal(disguised.data.submissions[0].receiptType, "image/png");
    assert.equal((await service.storage.from("payment-receipts").list(`${asha.id}/${disguised.data.registration.id}`)).data.length, 1, "nothing that was refused is left behind");
  });

  test("a receipt is private: the owner and admins open it for a minute, nobody else at all", async () => {
    const { event, mine } = await fresh();
    const { data } = await pay(asha, event);
    const id = data.submissions[0].id;
    const { data: row } = await service.from("payment_submissions").select("receipt_storage_path").eq("id", id).single();
    const path = row.receipt_storage_path;

    const same = async (url) => assert.deepEqual(Buffer.from(await (await fetch(url)).arrayBuffer()), files.png);
    await same((await asha.api("GET", `/api/portal/payments/${id}/receipt`)).data.url);
    await same((await w.admin.api("GET", `/api/ops/payments/${id}`)).data.receiptUrl);

    refused(await bala.api("GET", `/api/portal/payments/${id}/receipt`), 404, "NOT_FOUND");
    refused(await bala.api("GET", `${event.path}/payment`), 404, "NOT_FOUND");
    refused(await pay(bala, event), 404, "NOT_FOUND");
    await assign(w.admin, w.staff, w.event, event);
    refused(await w.staff.api("GET", `/api/ops/payments/${id}`), 403, "FORBIDDEN");
    for (const db of [bala.db, w.staff.db, direct()]) {
      const box = db.storage.from("payment-receipts");
      assert.ok((await box.download(path)).error);
      assert.ok((await box.createSignedUrl(path, 60)).error);
      assert.deepEqual((await box.list(`${asha.id}/${mine.id}`)).data ?? [], []);
      assert.deepEqual((await db.from("payment_submissions").select("id")).data ?? [], []);
      assert.deepEqual((await db.from("payment_details").select("id")).data ?? [], []);
    }
    assert.ok((await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/payment-receipts/${path}`)).status >= 400);
    const staffLog = await w.staff.db.from("audit_logs").select("action").eq("event_id", event.id);
    assert.ok(!staffLog.data.some((r) => r.action.startsWith("PAYMENT")), "staff don't see payments in the log");
  });

  test("participants can't put files in storage themselves, or claim one that isn't theirs", async () => {
    const { event, mine } = await fresh();
    const box = asha.db.storage.from("payment-receipts");
    const own = `${asha.id}/${mine.id}/mine.png`;
    assert.ok((await box.upload(own, files.png, { contentType: "image/png" })).error);
    const claim = (path) => asha.db.rpc("submit_payment", { p_event_id: event.id, p_path: path, p_file_name: "x" });
    assert.equal((await claim(own)).error?.hint, "VALIDATION_ERROR");
    const foreign = `${bala.id}/${mine.id}/theirs.png`;
    assert.ifError((await service.storage.from("payment-receipts").upload(foreign, files.png, { contentType: "image/png" })).error);
    assert.equal((await claim(foreign)).error?.hint, "VALIDATION_ERROR");
    await pay(asha, event);
    const { data: row } = await asha.db.from("payment_submissions").select("receipt_storage_path").eq("registration_id", mine.id).single();
    assert.ok((await box.update(row.receipt_storage_path, files.pdf)).error);
    await box.remove([row.receipt_storage_path]);
    assert.ok((await service.storage.from("payment-receipts").download(row.receipt_storage_path)).data, "still there");
  });

  test("replacing a waiting receipt keeps the old one, and an admin can't approve what was replaced", async () => {
    const { event } = await fresh();
    const old = (await pay(asha, event)).data.submissions[0].id;
    const { data } = await pay(asha, event);
    assert.deepEqual(data.submissions.map((s) => s.status), ["PENDING", "SUPERSEDED"]);
    refused(await w.admin.api("POST", `/api/ops/payments/${old}/approve`), 409, "DUPLICATE", /replaced/);
  });

  test("two admins deciding at once: one counts", async () => {
    const { event } = await fresh();
    const { id } = (await pay(asha, event)).data.submissions[0];
    const answers = await Promise.all([w.admin.api("POST", `/api/ops/payments/${id}/approve`), w.admin.api("POST", `/api/ops/payments/${id}/reject`, { reason: "No" }), w.admin.api("POST", `/api/ops/payments/${id}/approve`)]);
    assert.deepEqual(tally(answers.map((a) => a.status)), { 200: 1, 409: 2 });
  });

  test("the deadline stops a first receipt, and a cancelled registration can't pay", async () => {
    const { event, mine } = await fresh();
    await w.admin.api("PATCH", `${event.ops}/portal`, { paymentDeadline: from(-60_000) });
    refused(await pay(asha, event), 422, "VALIDATION_ERROR", /deadline/);
    await w.admin.api("PATCH", `${event.ops}/portal`, { paymentDeadline: null });
    assert.equal((await pay(asha, event)).status, 201);
    refused(await w.admin.api("DELETE", `/api/events/${event.id}/participants/${mine.id}`), 422, "VALIDATION_ERROR", /receipt/);
    assert.equal((await w.admin.api("PATCH", `/api/events/${event.id}/participants/${mine.id}`, { registrationStatus: "CANCELLED" })).status, 200);
    refused(await pay(asha, event), 422, "VALIDATION_ERROR", /cancelled/);
    await w.admin.api("PATCH", `/api/events/${event.id}/participants/${mine.id}`, { registrationStatus: "CONFIRMED" });
    const back = (await asha.api("GET", `${event.path}/registration`)).data;
    assert.deepEqual([back.registrationStatus, back.paymentStatus, back.ticketReady], ["CONFIRMED", "PENDING", false], "brought back, still to be paid");
    const told = (await asha.api("GET", "/api/portal/notifications")).data.notifications.filter((n) => n.eventId === event.id && n.type === "REGISTRATION").map((n) => n.title);
    assert.deepEqual(told.slice(0, 2), ["Registration restored", "Registration cancelled"]);
  });

  test("the fee can be set after the import, and whoever has sent a receipt keeps their amount", async () => {
    const event = await open(w.admin);
    await register(asha, event);
    const fee = (registrationFee) => w.admin.api("PATCH", `${event.ops}/portal`, { registrationFee });
    const seen = async (who) => { const { data } = await who.api("GET", `${event.path}/registration`); return [data.paymentStatus, data.amountDue, data.ticketReady]; };
    assert.deepEqual(await seen(asha), ["NOT_REQUIRED", 0, true]);
    await fee(100);
    assert.deepEqual(await seen(asha), ["PENDING", 100, false]);
    assert.equal((await pay(asha, event)).data.submissions[0].amount, 100);
    await register(bala, event);
    await fee(900);
    assert.deepEqual([await seen(asha), await seen(bala)], [["PENDING", 100, false], ["PENDING", 900, false]]);
    await fee(0);
    assert.deepEqual([await seen(asha), await seen(bala)], [["PENDING", 100, false], ["NOT_REQUIRED", 0, true]]);
  });

  test("organisers' desk doesn't change: someone who hasn't paid here can still be checked in by name", async () => {
    const { event, mine } = await fresh();
    assert.equal((await w.admin.api("GET", `/api/events/${event.id}/participants`)).data.length, 1);
    assert.equal((await w.admin.api("POST", `/api/events/${event.id}/attendance/check-in`, { registrationId: mine.id })).data.outcome, "CHECKED_IN");
  });
});

describe("announcements", () => {
  const input = (over = {}) => ({ title: `News ${randomUUID()}`, content: "Something happened.", category: "GENERAL", priority: "NORMAL", visibility: "REGISTERED", ...over });
  const publish = async (over) => {
    const made = await make(w.admin, "/api/ops/announcements", input(over));
    assert.equal(made.status, "DRAFT");
    const done = await w.admin.api("POST", `/api/ops/announcements/${made.id}/publish`, {}, p.opsAnnouncementSchema);
    assert.equal(done.data.status, "PUBLISHED");
    return made;
  };
  const sees = async (who, id) => {
    const { data } = await who.api("GET", "/api/portal/announcements", undefined, p.announcementSchema.array());
    const listed = data.some((a) => a.id === id);
    assert.equal((await who.api("GET", `/api/portal/announcements/${id}`)).status, listed ? 200 : 404);
    return listed;
  };

  test("each kind reaches the right people and no others", async () => {
    const event = await open(w.admin);
    const hidden = await open(w.admin, { isPublished: false });
    await register(asha, event);
    const all = {};
    for (const [visibility, eventId] of [["PUBLIC", null], ["EVENT", event.id], ["REGISTERED", event.id], ["INTERNAL", event.id]]) all[visibility] = (await publish({ visibility, eventId })).id;
    const draft = (await make(w.admin, "/api/ops/announcements", input({ eventId: event.id }))).id;
    const elsewhere = (await publish({ visibility: "PUBLIC", eventId: hidden.id })).id;
    assert.deepEqual([await sees(asha, all.PUBLIC), await sees(asha, all.EVENT), await sees(asha, all.REGISTERED), await sees(asha, all.INTERNAL), await sees(asha, draft), await sees(asha, elsewhere)], [true, true, true, false, false, false]);
    assert.deepEqual([await sees(bala, all.PUBLIC), await sees(bala, all.EVENT), await sees(bala, all.REGISTERED), await sees(bala, all.INTERNAL)], [true, true, false, false]);
    const direct = await asha.db.from("announcements").select("id").in("id", [all.INTERNAL, draft, elsewhere]);
    assert.deepEqual(direct.data, []);

    const heard = async (who) => (await noticesOf(who)).notifications.filter((n) => n.type === "ANNOUNCEMENT").map((n) => n.relatedUrl.split("/").pop());
    const [a, b] = [await heard(asha), await heard(bala)];
    for (const id of [all.PUBLIC, all.EVENT, all.REGISTERED]) assert.equal(a.filter((x) => x === id).length, 1);
    assert.ok(!a.includes(all.INTERNAL) && b.includes(all.PUBLIC) && !b.includes(all.REGISTERED));
  });

  test("reading marks it, and its notification, for that person only", async () => {
    const { id } = await publish({ visibility: "PUBLIC" });
    const before = (await noticesOf(asha)).unread;
    assert.equal((await asha.api("POST", `/api/portal/announcements/${id}/read`)).data.isRead, true);
    await asha.api("POST", `/api/portal/announcements/${id}/read`);
    assert.equal((await noticesOf(asha)).unread, before - 1);
    assert.equal((await bala.api("GET", `/api/portal/announcements/${id}`)).data.isRead, false);
    const { id: internal } = await publish({ visibility: "INTERNAL" });
    refused(await asha.api("POST", `/api/portal/announcements/${internal}/read`), 404, "NOT_FOUND");
  });

  test("a scheduled one stays hidden until its time, then arrives once", async () => {
    const made = await make(w.admin, "/api/ops/announcements", input({ visibility: "PUBLIC" }));
    refused(await w.admin.api("POST", `/api/ops/announcements/${made.id}/publish`, { publishAt: from(-day) }), 422, "VALIDATION_ERROR");
    assert.equal((await w.admin.api("POST", `/api/ops/announcements/${made.id}/publish`, { publishAt: from(day) })).status, 200);
    assert.equal(await sees(asha, made.id), false);
    await service.from("announcements").update({ published_at: from(-1000) }).eq("id", made.id);
    assert.equal(await sees(asha, made.id), true);
    await Promise.all([noticesOf(asha), noticesOf(asha), noticesOf(bala)]);
    for (const who of [asha, bala]) assert.equal((await noticesOf(who)).notifications.filter((n) => n.relatedUrl.endsWith(made.id)).length, 1);
  });

  test("editing and archiving", async () => {
    const { id } = await publish({ visibility: "PUBLIC" });
    await w.admin.api("PATCH", `/api/ops/announcements/${id}`, { title: "Better title" });
    assert.equal((await asha.api("GET", `/api/portal/announcements/${id}`)).data.title, "Better title");
    refused(await w.admin.api("PATCH", `/api/ops/announcements/${id}`, { visibility: "REGISTERED" }), 422, "VALIDATION_ERROR", /event/);
    await w.admin.api("POST", `/api/ops/announcements/${id}/archive`);
    assert.equal(await sees(asha, id), false);
  });

  test("staff write only for events where an admin allows it", async () => {
    const [mine, notAllowed] = [await open(w.admin), await open(w.admin)];
    const staff = await person("STAFF");
    const set = (announcementEventIds) => w.admin.api("PATCH", `/api/staff/${staff.id}`, { name: staff.name, email: staff.email, role: "STAFF", assignedEventIds: [mine.id, notAllowed.id], announcementEventIds });
    await set([]);
    refused(await staff.api("POST", "/api/ops/announcements", input({ eventId: mine.id })), 403, "FORBIDDEN");
    assert.deepEqual((await set([mine.id])).data.announcementEventIds, [mine.id]);
    const made = await make(staff, "/api/ops/announcements", input({ eventId: mine.id }));
    assert.equal((await staff.api("POST", `/api/ops/announcements/${made.id}/publish`, {})).status, 200);
    refused(await staff.api("POST", "/api/ops/announcements", input({ eventId: notAllowed.id })), 403, "FORBIDDEN");
    refused(await staff.api("POST", "/api/ops/announcements", input({ eventId: mine.id, visibility: "PUBLIC" })), 403, "FORBIDDEN");
    refused(await staff.api("PATCH", `/api/ops/announcements/${made.id}`, { eventId: notAllowed.id }), 403, "FORBIDDEN");
    const draft = await make(w.admin, "/api/ops/announcements", input({ eventId: notAllowed.id }));
    refused(await staff.api("PATCH", `/api/ops/announcements/${draft.id}`, { title: "x" }), 404, "NOT_FOUND");
    const { data } = await staff.api("GET", "/api/ops/announcements", undefined, p.opsAnnouncementsSchema);
    assert.deepEqual(data.writable.map((e) => e.id), [mine.id]);
    assert.ok(!data.announcements.some((a) => a.id === draft.id));
    // Saving someone without mentioning announcements leaves the right as it was.
    await assign(w.admin, staff, mine);
    assert.equal((await staff.api("GET", "/api/ops/announcements")).data.writable.length, 1);
  });
});

describe("event information", () => {
  const add = (event, kind, body) => make(w.admin, `${event.ops}/content/${kind}`, body);

  test("milestones: published ones only, and progress from their real dates", async () => {
    const event = await open(w.admin);
    const step = (title, startAt, over) => add(event, "milestones", { title, milestoneType: "OTHER", startAt, isPublished: true, ...over });
    await step("Later", from(day));
    await step("Done", from(-day));
    await step("Now", from(-1000), { endAt: from(day) });
    const secret = await step("Secret", from(day), { isPublished: false });
    await step("Called off early", from(day), { status: "COMPLETED" });
    const { data } = await bala.api("GET", `${event.path}/milestones`, undefined, p.milestonesSchema);
    assert.deepEqual(data.milestones.map((m) => [m.title, m.state]), [["Done", "COMPLETED"], ["Now", "CURRENT"], ["Later", "UPCOMING"], ["Called off early", "COMPLETED"]]);
    assert.deepEqual([data.completed, data.total], [2, 4]);
    assert.deepEqual((await bala.db.from("event_milestones").select("id").eq("id", secret.id)).data, []);
    refused(await w.admin.api("POST", `${event.ops}/content/milestones`, { title: "Bad", milestoneType: "OTHER", startAt: from(day), endAt: from(0) }), 422, "VALIDATION_ERROR");
  });

  test("the schedule with its notes is for people registered for that event", async () => {
    const [event, other] = [await open(w.admin), await open(w.admin)];
    await register(asha, event);
    const entry = await add(event, "schedule", { title: "Briefing", startAt: "2027-01-20T10:00", venue: "Hall 1", category: "BRIEFING", isPublished: true });
    assert.equal(Date.parse(entry.startAt), Date.parse("2027-01-20T04:30:00Z"), "a time without a zone is India's");
    await add(event, "schedule", { title: "Not yet", startAt: "2027-01-20T11:00", category: "OTHER" });
    const otherEntry = await add(other, "schedule", { title: "Theirs", startAt: "2027-01-20T10:00", category: "OTHER", isPublished: true });
    assert.deepEqual((await asha.api("GET", `${event.path}/schedule`, undefined, p.scheduleEntrySchema.array())).data.map((s) => s.title), ["Briefing"]);
    refused(await bala.api("GET", `${event.path}/schedule`), 404, "NOT_FOUND");
    assert.deepEqual((await bala.db.from("event_schedule").select("id").eq("id", entry.id)).data, []);
    refused(await asha.api("GET", `${other.path}/schedule`), 404, "NOT_FOUND");
    assert.deepEqual((await asha.db.from("event_schedule").select("id").eq("id", otherEntry.id)).data, []);

    const changes = async () => (await noticesOf(asha)).notifications.filter((n) => n.type === "SCHEDULE" && n.eventId === event.id).length;
    assert.equal(await changes(), 1);
    await w.admin.api("PATCH", `${event.ops}/content/schedule/${entry.id}`, { venue: "Hall 2" });
    assert.equal((await asha.api("GET", `${event.path}/schedule`)).data[0].venue, "Hall 2");
    assert.equal(await changes(), 1, "one unread message is enough");
    refused(await w.admin.api("PATCH", `${other.ops}/content/schedule/${entry.id}`, { venue: "x" }), 404, "NOT_FOUND");
  });

  test("resources go to who they are for", async () => {
    const event = await open(w.admin, { registrationFee: 5 });
    await register(asha, event);
    for (const visibility of ["PUBLIC", "REGISTERED", "CONFIRMED"]) await add(event, "resources", { title: visibility, resourceType: "LINK", resourceUrl: "https://example.com/x", visibility, isPublished: true });
    await add(event, "resources", { title: "Draft", resourceType: "LINK", resourceUrl: "https://example.com/x", visibility: "PUBLIC" });
    const titles = async (who) => (await who.api("GET", `${event.path}/resources`, undefined, p.resourceSchema.array())).data.map((r) => r.title);
    assert.deepEqual(await titles(bala), ["PUBLIC"]);
    assert.deepEqual(await titles(asha), ["PUBLIC", "REGISTERED"]);
    const sent = await upload(asha.token, `${event.path}/payment/receipt`, files.png);
    await w.admin.api("POST", `/api/ops/payments/${sent.data.submissions[0].id}/approve`);
    assert.deepEqual(await titles(asha), ["PUBLIC", "REGISTERED", "CONFIRMED"]);
    refused(await w.admin.api("POST", `${event.ops}/content/resources`, { title: "x", resourceType: "LINK", resourceUrl: "javascript:alert(1)", visibility: "PUBLIC" }), 422, "VALIDATION_ERROR");
  });

  test("rules keep a version, and can be ordered and removed", async () => {
    const event = await open(w.admin);
    const [a, b] = [await add(event, "rules", { title: "General", content: "Be fair.", isPublished: true }), await add(event, "rules", { title: "Flags", content: "flag{...}", isPublished: true })];
    const list = async () => (await bala.api("GET", `${event.path}/rules`, undefined, p.ruleSchema.array())).data;
    await w.admin.api("PATCH", `${event.ops}/content/rules/${a.id}`, { content: "Be fair and kind." });
    await w.admin.api("PATCH", `${event.ops}/content/rules/${b.id}`, { isPublished: true });
    assert.deepEqual((await list()).map((r) => [r.title, r.version]), [["General", 2], ["Flags", 1]]);
    await w.admin.api("PATCH", `${event.ops}/content/rules`, { ids: [b.id, a.id] });
    assert.deepEqual((await list()).map((r) => r.title), ["Flags", "General"]);
    assert.equal((await w.admin.api("DELETE", `${event.ops}/content/rules/${a.id}`)).status, 204);
    assert.equal((await list()).length, 1);
    refused(await w.admin.api("GET", `${event.ops}/content/profiles`), 404, "NOT_FOUND");
  });

  test("a change of status reaches the people registered", async () => {
    const event = await open(w.admin);
    await register(asha, event);
    await w.admin.api("PATCH", `${event.ops}/portal`, { portalStatus: "LIVE" });
    await w.admin.api("PATCH", `/api/events/${event.id}`, { status: "CANCELLED" });
    const mine = (await noticesOf(asha)).notifications.filter((n) => n.eventId === event.id && n.type === "EVENT_STATUS").map((n) => n.title);
    assert.deepEqual(mine, ["Event cancelled", "Event status changed"]);
    assert.equal((await asha.api("GET", event.path)).data.currentStatus, "CANCELLED");
    assert.ok(!(await noticesOf(bala)).notifications.some((n) => n.eventId === event.id));
  });

  test("notifications are the person's own", async () => {
    const { notifications } = await noticesOf(asha);
    refused(await bala.api("PATCH", `/api/portal/notifications/${notifications[0].id}/read`), 404, "NOT_FOUND");
    assert.equal((await asha.api("PATCH", `/api/portal/notifications/${notifications[0].id}/read`)).status, 200);
    await asha.api("POST", "/api/portal/notifications/read");
    assert.equal((await noticesOf(asha)).unread, 0);
  });

  test("CTF news has its own kind, and reminders come once", async () => {
    const who = await participant();
    // Three hours from now in India, whatever day that is.
    const soon = new Date(Date.now() + 3 * 3_600_000 + 5.5 * 3_600_000).toISOString();
    const early = new Date(Date.now() + 2 * day).toISOString().slice(0, 10);
    const event = await open(w.admin, { registrationFee: 5, paymentDeadline: from(day) }, { date: soon.slice(0, 10), startTime: soon.slice(11, 16) < "23:58" ? soon.slice(11, 16) : "23:58", endTime: "23:59" });
    const later = await open(w.admin, {}, { date: early });
    await register(who, event);
    await register(who, later);
    const news = await make(w.admin, "/api/ops/announcements", { eventId: event.id, title: "Hint", content: "Look closer.", category: "CHALLENGE_UPDATE", priority: "NORMAL", visibility: "REGISTERED" });
    await w.admin.api("POST", `/api/ops/announcements/${news.id}/publish`, {});
    await Promise.all([noticesOf(who), noticesOf(who), noticesOf(who)]);
    const all = (await noticesOf(who)).notifications;
    assert.deepEqual(all.filter((n) => n.type === "CTF_UPDATE").map((n) => n.title), ["Hint"]);
    assert.deepEqual(all.filter((n) => n.type === "REMINDER").map((n) => [n.title, n.eventId]).sort(), [["Payment receipt needed", event.id], ["Starting soon", event.id]]);
  });

  test("the dashboard brings it together", async () => {
    const who = await participant();
    const event = await open(w.admin, { registrationFee: 5, paymentDeadline: from(day) });
    await register(who, event);
    await add(event, "milestones", { title: "Opening", milestoneType: "CTF_START", startAt: from(2 * day), isPublished: true });
    const { data } = await who.api("GET", "/api/portal/dashboard", undefined, p.dashboardSchema);
    assert.deepEqual([data.events.length, data.events[0].progress], [1, { completed: 0, total: 1 }]);
    assert.deepEqual(data.upcoming.map((u) => u.title), ["Payment deadline", "Opening"]);
  });
});
