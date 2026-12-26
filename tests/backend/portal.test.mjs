import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, describe, test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import * as p from "../../src/types/portal.ts";
import { api, assign, direct, eventInput, files, goodieInput, linkFor, make, participant, participantInput, person, service, signupInput, tally, upload, world } from "./helpers.mjs";

const details = (over = {}) => ({ name: "Asha Rao", phone: "+91 98765 43210", college: "Test College", department: "CSE", year: "3", ...over });
const day = 86_400_000;
const from = (ms) => new Date(Date.now() + ms).toISOString();

/** An event that is open in the portal. */
async function open(admin, settings = {}, event = {}) {
  const made = await make(admin, "/api/events", eventInput({ status: "UPCOMING", ...event }));
  const saved = await admin.api("PATCH", `/api/ops/events/${made.id}/portal`, { isPublished: true, portalStatus: "REGISTRATION_OPEN", ...settings }, p.portalSettingsSchema);
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  return { ...made, path: `/api/portal/events/${made.id}`, ops: `/api/ops/events/${made.id}` };
}
const register = async (who, event, over) => {
  const answer = await who.api("POST", `${event.path}/register`, details(over), p.registrationSchema);
  assert.equal(answer.status, 201, JSON.stringify(answer.json));
  return answer.data;
};
const refused = (answer, status, code, words) => {
  assert.equal(answer.status, status, JSON.stringify(answer.json));
  assert.equal(answer.code, code);
  if (words) assert.match(answer.json.error.message, words);
};
const noticesOf = async (who) => (await who.api("GET", "/api/portal/notifications", undefined, p.notificationsSchema)).data;

let w, asha, bala, paid;
before(async () => {
  w = await world();
  [asha, bala] = await Promise.all([participant({ name: "Asha Rao" }), participant({ name: "Bala Iyer" })]);
  paid = await open(w.admin, { registrationFee: 250.5, paymentUpiId: "test@bank", paymentInstructions: "Pay and keep the receipt." }, { name: "Paid Night" });
});

describe("participant accounts", () => {
  test("signing up gives a participant, whatever else is sent", async () => {
    const who = await participant({ role: "ADMIN", app_metadata: { role: "ADMIN" } });
    const { data } = await service.from("profiles").select("role").eq("id", who.id).single();
    assert.equal(data.role, "PARTICIPANT");
    const me = await who.api("GET", "/api/portal/me", undefined, p.profileSchema);
    assert.equal(me.data.college, "Test College");
    assert.equal(me.data.emailConfirmed, true);
  });

  test("going around our API with a role in the sign-up data doesn't help either", async () => {
    const email = `${randomUUID()}@example.com`;
    const { data, error } = await direct().auth.signUp({ email, password: "password-123", options: { data: { full_name: "Mallory", role: "ADMIN", phone: "not a phone" } } });
    assert.ifError(error);
    assert.equal((await service.from("profiles").select("role").eq("id", data.user.id).single()).data.role, "PARTICIPANT");
  });

  test("signing in is refused until the email is confirmed", async () => {
    const input = signupInput();
    assert.equal((await api()("POST", "/api/portal/signup", input)).data.confirmEmail, true);
    const signIn = () => direct().auth.signInWithPassword(input);
    assert.equal((await signIn()).error?.code, "email_not_confirmed");
    await fetch(await linkFor(input.email), { redirect: "manual" });
    assert.ifError((await signIn()).error);
  });

  test("a second account with the same email is refused, also in capitals", async () => {
    refused(await api()("POST", "/api/portal/signup", signupInput({ email: asha.email })), 409, "DUPLICATE");
    refused(await api()("POST", "/api/portal/signup", signupInput({ email: asha.email.toUpperCase() })), 409, "DUPLICATE");
  });

  test("every field is checked", async () => {
    for (const [over, path] of [
      [{ name: " " }, "name"], [{ email: "nope" }, "email"], [{ phone: "12" }, "phone"], [{ college: "" }, "college"], [{ department: "" }, "department"], [{ year: "" }, "year"],
      [{ password: "short1", confirmPassword: "short1" }, "password"], [{ password: "onlyletters", confirmPassword: "onlyletters" }, "password"], [{ confirmPassword: "different1" }, "confirmPassword"],
    ]) {
      const answer = await api()("POST", "/api/portal/signup", signupInput(over));
      refused(answer, 422, "VALIDATION_ERROR");
      assert.ok(answer.json.error.fields.some((field) => field.path === path), `${path} is named`);
    }
  });

  test("a forgotten password can be replaced with the link in the email", async () => {
    const who = await participant();
    await fetch(`${process.env.MAILBOX_URL}/api/v1/messages`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.ifError((await direct().auth.resetPasswordForEmail(who.email, { redirectTo: "http://localhost:3000/portal/reset-password" })).error);
    const landed = (await fetch(await linkFor(who.email), { redirect: "manual" })).headers.get("location");
    assert.match(landed, /^http:\/\/localhost:3000\/portal\/reset-password#/);
    const token = new URLSearchParams(new URL(landed).hash.slice(1));
    const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    await client.auth.setSession({ access_token: token.get("access_token"), refresh_token: token.get("refresh_token") });
    assert.ifError((await client.auth.updateUser({ password: "a-new-password-1" })).error);
    assert.ok((await direct().auth.signInWithPassword(who)).error);
    assert.ifError((await direct().auth.signInWithPassword({ email: who.email, password: "a-new-password-1" })).error);
  });

  test("the profile changes only what it may", async () => {
    const who = await participant();
    const saved = await who.api("PATCH", "/api/portal/me", { college: "New College", role: "ADMIN", email: "x@example.com", id: asha.id }, p.profileSchema);
    assert.equal(saved.data.college, "New College");
    assert.equal(saved.data.email, who.email);
    assert.equal((await service.from("profiles").select("role").eq("id", who.id).single()).data.role, "PARTICIPANT");
    refused(await who.api("PATCH", "/api/portal/me", { phone: "x" }), 422, "VALIDATION_ERROR");
  });
});

describe("who may go where", () => {
  const own = () => [
    ["GET", "/api/portal/me"], ["PATCH", "/api/portal/me", { year: "1" }], ["GET", "/api/portal/dashboard"], ["GET", "/api/portal/my-events"], ["GET", "/api/portal/events"], ["GET", paid.path],
    ["GET", `${paid.path}/registration`], ["POST", `${paid.path}/register`, details()], ["GET", `${paid.path}/payment`], ["POST", `${paid.path}/payment/receipt`, {}], ["POST", `${paid.path}/payment/resubmit`, {}],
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

  test("signed-out visitors are sent to the portal's own sign-in page", async () => {
    const page = (path) => fetch(process.env.API_URL + path, { redirect: "manual" });
    for (const path of ["dashboard", "events", "my-events", "announcements", "profile", "notifications"]) assert.match((await page(`/portal/${path}`)).headers.get("location"), /\/portal\/login\?next=/);
    for (const path of ["login", "signup", "forgot-password", "reset-password"]) assert.equal((await page(`/portal/${path}`)).status, 200, path);
  });

  test("participants don't show up among the staff", async () => {
    const { data } = await w.admin.api("GET", "/api/staff");
    assert.ok(!data.some((row) => row.id === asha.id));
    refused(await w.admin.api("PATCH", `/api/staff/${asha.id}`, { name: "A", email: asha.email, role: "ADMIN", assignedEventIds: [] }), 404, "NOT_FOUND");
  });
});

describe("registering", () => {
  test("only published events can be found", async () => {
    const hidden = await open(w.admin, { isPublished: false });
    const draft = await open(w.admin, {}, { status: "DRAFT" });
    const { data } = await asha.api("GET", "/api/portal/events", undefined, p.portalEventSchema.array());
    const ids = data.map((e) => e.id);
    assert.ok(ids.includes(paid.id));
    for (const event of [hidden, draft, w.event]) {
      assert.ok(!ids.includes(event.id));
      refused(await asha.api("GET", `/api/portal/events/${event.id}`), 404, "NOT_FOUND");
      refused(await asha.api("POST", `/api/portal/events/${event.id}/register`, details()), 404, "NOT_FOUND");
    }
    refused(await asha.api("GET", "/api/portal/events/nonsense"), 404, "NOT_FOUND");
  });

  test("a free event confirms at once, with a number and a pass that works at the door", async () => {
    const event = await open(w.admin, {}, { status: "LIVE" });
    const mine = await register(asha, event, { paymentStatus: "APPROVED", registrationStatus: "CONFIRMED", code: "HACK", participantId: bala.id });
    assert.deepEqual([mine.registrationStatus, mine.paymentStatus, mine.registrationNumber], ["CONFIRMED", "NOT_REQUIRED", "TSN-001"]);
    refused(await asha.api("POST", `${event.path}/register`, details()), 409, "DUPLICATE");
    const { data: row } = await service.from("event_registrations").select("participants(user_id)").eq("id", mine.id).single();
    assert.equal(row.participants.user_id, asha.id);
    assert.equal((await bala.api("GET", `${event.path}/registration`)).data, null);

    const scanned = await w.admin.api("POST", `/api/events/${event.id}/attendance/scan`, { qrToken: mine.qrToken });
    assert.equal(scanned.data.outcome, "CHECKED_IN");
    assert.equal(scanned.data.participant.name, "Asha Rao");
    assert.ok((await asha.api("GET", `${event.path}/registration`)).data.checkedInAt);
  });

  test("required details are checked", async () => {
    const event = await open(w.admin, { requireStudentNumber: true });
    for (const over of [{ name: "" }, { phone: "" }, { college: "" }, { department: "" }, { year: "" }, {}]) refused(await asha.api("POST", `${event.path}/register`, details(over)), 422, "VALIDATION_ERROR");
    await register(asha, event, { studentNumber: "21BCE0001" });
  });

  test("an event's own questions and team size are enforced, also for direct calls", async () => {
    const registrationFields = [
      { key: "handle", label: "CTF username", type: "TEXT", required: true, options: [], help: "" },
      { key: "track", label: "Preferred track", type: "SELECT", required: true, options: ["Web", "Crypto"], help: "" },
      { key: "consent", label: "I agree to the rules", type: "CHECKBOX", required: true, options: [], help: "" },
      { key: "site", label: "Your site", type: "URL", required: false, options: [], help: "" },
    ];
    const event = await open(w.admin, { registrationFields, teamMin: 2, teamMax: 3 });
    const answers = { handle: "asha", track: "Web", consent: "true" };
    const good = { teamName: "Null Pointers", teamMembers: [{ name: "Bala" }], answers };
    for (const [over, words] of [
      [{ ...good, answers: { ...answers, handle: " " } }, /CTF username/], [{ ...good, answers: { ...answers, track: "Pwn" } }, /Preferred track/], [{ ...good, answers: { ...answers, consent: "" } }, /agree/],
      [{ ...good, answers: { ...answers, site: "javascript:alert(1)" } }, /Your site/], [{ ...good, teamMembers: [] }, /2 to 3 people/], [{ ...good, teamName: "" }, /team name/],
      [{ ...good, teamMembers: [1, 2, 3].map((n) => ({ name: `P${n}` })) }, /2 to 3 people/],
    ]) refused(await asha.api("POST", `${event.path}/register`, details(over)), 422, "VALIDATION_ERROR", words);
    assert.equal((await asha.db.rpc("register_for_event", { p_event_id: event.id, p_input: { ...details(), ...good, answers: {} } })).error.hint, "VALIDATION_ERROR");
    const mine = await register(asha, event, { ...good, answers: { ...answers, unasked: "x" } });
    assert.deepEqual(mine.registrationData.answers.map((a) => [a.label, a.value]), [["CTF username", "asha"], ["Preferred track", "Web"], ["I agree to the rules", "Yes"]]);
    assert.equal(mine.registrationData.teamName, "Null Pointers");
  });

  test("closed, not yet open and full events refuse", async () => {
    for (const [settings, words] of [
      [{ portalStatus: "UPCOMING" }, /hasn't opened/], [{ portalStatus: "REGISTRATION_CLOSED" }, /closed/], [{ portalStatus: "LIVE" }, /closed/],
      [{ registrationOpensAt: from(day) }, /hasn't opened/], [{ registrationClosesAt: from(-day) }, /closed/],
    ]) refused(await asha.api("POST", `${(await open(w.admin, settings)).path}/register`, details()), 422, "VALIDATION_ERROR", words);
  });

  test("the last place goes to one person, and an unpaid registration holds it", async () => {
    const event = await open(w.admin, { registrationFee: 10 }, { capacity: 1 });
    const answers = await Promise.all([asha, bala].map((who) => who.api("POST", `${event.path}/register`, details())));
    assert.deepEqual(tally(answers.map((a) => a.status)), { 201: 1, 409: 1 });
    assert.equal((await w.admin.api("POST", `/api/events/${event.id}/participants`, participantInput())).code, "LIMIT_REACHED");
  });

  test("the same button pressed twice registers once", async () => {
    const event = await open(w.admin);
    const answers = await Promise.all([1, 2, 3, 4].map(() => asha.api("POST", `${event.path}/register`, details())));
    assert.deepEqual(tally(answers.map((a) => a.status)), { 201: 1, 409: 3 });
  });

  test("changing the profile doesn't change what was registered, and an organiser's correction doesn't change the profile", async () => {
    const who = await participant({ name: "Before Name" });
    const event = await open(w.admin);
    const mine = await register(who, event, { name: "Before Name" });
    await who.api("PATCH", "/api/portal/me", { name: "After Name", college: "Other" });
    const seen = async () => (await w.admin.api("GET", `/api/events/${event.id}/participants/${mine.id}`)).data;
    assert.deepEqual([(await seen()).name, (await seen()).college], ["Before Name", "Test College"]);
    await w.admin.api("PATCH", `/api/events/${event.id}/participants/${mine.id}`, { name: "Corrected Name" });
    assert.equal((await seen()).name, "Corrected Name");
    assert.equal((await who.api("GET", "/api/portal/me")).data.name, "After Name");
  });

  test("an organiser's entry is linked to an account only when name and proven email match", async () => {
    const email = `${randomUUID()}@example.com`;
    const event = await open(w.admin);
    const entry = await make(w.admin, `/api/events/${event.id}/participants`, participantInput({ name: "Listed Person", email }));
    // Somebody who can't read that mailbox: their account is made without proof of the address.
    const thief = await person("PARTICIPANT", "Listed Person");
    await service.auth.admin.updateUserById(thief.id, { email, email_confirm: true });
    assert.equal((await thief.api("GET", "/api/portal/me")).data.emailConfirmed, false);
    assert.deepEqual((await thief.api("GET", "/api/portal/my-events")).data, []);
    await service.auth.admin.deleteUser(thief.id);

    const other = await participant({ name: "Listed Person" });
    await other.api("GET", "/api/portal/me");
    assert.deepEqual((await other.api("GET", "/api/portal/my-events")).data, []);

    const owner = await participant({ name: "listed  person", email });
    await owner.api("GET", "/api/portal/me");
    const { data } = await owner.api("GET", "/api/portal/my-events", undefined, p.myEventSchema.array());
    assert.deepEqual(data.map((row) => row.registration.id), [entry.id]);
    assert.equal((await w.admin.api("GET", `/api/events/${event.id}/participants/${entry.id}`)).data.name, "Listed Person");
  });

  test("an import leaves out people who registered themselves", async () => {
    const event = await open(w.admin);
    await register(asha, event);
    const { data } = await w.admin.api("POST", `/api/events/${event.id}/participants/import`, { participants: [participantInput({ name: "Asha Rao", email: asha.email }), participantInput()] });
    assert.deepEqual([data.imported, data.failed], [1, 1]);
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
    assert.deepEqual([mine.registrationStatus, mine.paymentStatus, mine.amountDue, mine.qrToken], ["PENDING", "PENDING", 100, null]);
    const { data: listed } = await w.admin.api("GET", `/api/ops/payments?eventId=${event.id}`, undefined, p.opsPaymentsSchema);
    assert.deepEqual([listed.awaiting.length, listed.payments.length], [1, 0]);

    // Not confirmed, so not let in and not given anything.
    refused(await w.admin.api("POST", `/api/events/${event.id}/attendance/check-in`, { registrationId: mine.id }), 422, "VALIDATION_ERROR", /isn't confirmed/);
    refused(await w.admin.api("PATCH", `/api/events/${event.id}/participants/${mine.id}`, { registrationStatus: "CONFIRMED" }), 422, "VALIDATION_ERROR", /Payments/);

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
    assert.ok(done.approvedAt && done.qrToken);
    refused(await pay(asha, event), 422, "VALIDATION_ERROR", /already approved/);
    assert.equal((await w.admin.api("POST", `/api/events/${event.id}/attendance/scan`, { qrToken: done.qrToken })).data.outcome, "CHECKED_IN");

    const { data: log } = await w.admin.api("GET", `/api/audit-logs?eventId=${event.id}`);
    for (const action of ["PORTAL_REGISTERED", "PAYMENT_SUBMITTED", "PAYMENT_REJECTED", "PAYMENT_APPROVED"]) assert.ok(log.some((row) => row.action === action), action);
    const titles = (await noticesOf(asha)).notifications.filter((n) => n.eventId === event.id).map((n) => n.title).reverse();
    assert.deepEqual(titles, ["Registration submitted", "Receipt received", "Payment not approved", "Receipt received", "Payment approved", "Registration confirmed"]);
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
    assert.equal((await asha.api("GET", `${event.path}/registration`)).data.registrationStatus, "PENDING", "brought back, still to be paid");
    const told = (await asha.api("GET", "/api/portal/notifications")).data.notifications.filter((n) => n.eventId === event.id && n.type === "REGISTRATION").map((n) => n.title);
    assert.deepEqual(told.slice(0, 2), ["Registration restored", "Registration cancelled"]);
  });

  test("raising the fee later doesn't change what someone owes", async () => {
    const { event } = await fresh();
    await w.admin.api("PATCH", `${event.ops}/portal`, { registrationFee: 900 });
    assert.equal((await pay(asha, event)).data.submissions[0].amount, 100);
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

  test("the schedule is for people registered for that event", async () => {
    const [event, other] = [await open(w.admin), await open(w.admin)];
    await register(asha, event);
    const entry = await add(event, "schedule", { title: "Briefing", startAt: "2027-01-20T10:00", venue: "Hall 1", category: "BRIEFING", isPublished: true });
    assert.equal(Date.parse(entry.startAt), Date.parse("2027-01-20T04:30:00Z"), "a time without a zone is India's");
    await add(event, "schedule", { title: "Not yet", startAt: "2027-01-20T11:00", category: "OTHER" });
    const otherEntry = await add(other, "schedule", { title: "Theirs", startAt: "2027-01-20T10:00", category: "OTHER", isPublished: true });
    assert.deepEqual((await asha.api("GET", `${event.path}/schedule`, undefined, p.scheduleEntrySchema.array())).data.map((s) => s.title), ["Briefing"]);
    refused(await bala.api("GET", `${event.path}/schedule`), 404, "NOT_FOUND");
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
