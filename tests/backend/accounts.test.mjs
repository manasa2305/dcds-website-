/** Admins giving registered participants their accounts, from the admin panel. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, describe, test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import * as p from "../../src/types/portal.ts";
import { api, direct, eventInput, make, participantInput, person, service, world } from "./helpers.mjs";

const path = "/api/ops/accounts";
const results = p.accountResultSchema.array();
let w, event, second;
before(async () => {
  w = await world();
  [event, second] = await Promise.all([1, 2].map(() => make(w.admin, "/api/events", eventInput())));
  for (const { id } of [event, second]) assert.equal((await w.admin.api("PATCH", `/api/ops/events/${id}/portal`, { isPublished: true, portalStatus: "REGISTRATION_OPEN" })).status, 200);
});

const register = async (over, where = event) => {
  const input = participantInput(over);
  const { id } = await make(w.admin, `/api/events/${where.id}/participants`, input);
  return { id, name: input.name, email: input.email, registrationNumber: input.registrationNumber };
};
const send = async (rows, options = {}) => {
  const answer = await w.admin.api("POST", path, { rows, ...options }, results);
  assert.equal(answer.status, 200, JSON.stringify(answer.json));
  return answer.data;
};
const list = async () => (await w.admin.api("GET", path, undefined, p.participantAccountSchema.array())).data;
const statusOf = async (email) => (await list()).filter((a) => a.email === email).map((a) => a.status);
const signIn = async (email, password) => {
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  return { client, error, api: api(data.session?.access_token) };
};

describe("participant accounts from the admin panel", () => {
  test("only admins get in", async () => {
    const participant = await person("PARTICIPANT");
    const row = await register();
    for (const [method, address, body] of [["GET", path], ["POST", path, { rows: [row] }], ["POST", `${path}/${randomUUID()}/password`, {}]]) {
      assert.equal((await api()(method, address, body)).status, 401);
      for (const who of [w.staff, participant]) assert.equal((await who.api(method, address, body)).status, 403);
    }
    assert.deepEqual(await statusOf(row.email), ["NONE"]);
    for (const who of [w.admin, w.staff, participant]) assert.equal((await who.db.rpc("provision_participant", { p_participant_id: randomUUID(), p_user_id: who.id, p_temporary: true })).error?.code, "42501");
    const page = await fetch(`${process.env.API_URL}/ops/accounts`, { redirect: "manual" });
    assert.match(page.headers.get("location"), /\/ops\/login$/);
  });

  test("from the list to the participant's own dashboard", async () => {
    const [one, two] = [await register(), await register()];
    await register({ name: one.name, email: one.email }, second);

    // Checking changes nothing.
    assert.deepEqual((await send([one, two], { check: true })).map((r) => [r.outcome, r.temporaryPassword]), [["READY", undefined], ["READY", undefined]]);
    assert.deepEqual(await statusOf(one.email), ["NONE"]);

    // Case and spaces don't matter.
    const made = await send([{ ...one, email: one.email.toUpperCase(), name: ` ${one.name.toLowerCase()} `, registrationNumber: one.registrationNumber.toLowerCase() }, two]);
    assert.deepEqual(made.map((r) => r.outcome), ["CREATED", "CREATED"]);
    assert.match(made[0].temporaryPassword, /^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    assert.notEqual(made[0].temporaryPassword, made[1].temporaryPassword);
    assert.deepEqual(await statusOf(one.email), ["TEMPORARY"]);
    const { data: profile } = await service.from("profiles").select("role").eq("email", one.email).single();
    assert.equal(profile.role, "PARTICIPANT");

    const session = await signIn(one.email, made[0].temporaryPassword);
    assert.equal((await session.api("GET", "/api/portal/my-events")).code, "PASSWORD_CHANGE_REQUIRED");
    assert.ifError((await session.client.auth.updateUser({ password: "my-own-password-1" })).error);
    const mine = (await session.api("GET", "/api/portal/my-events", undefined, p.myEventSchema.array())).data;
    assert.deepEqual(mine.map((m) => m.event.id).sort(), [event.id, second.id].sort());
    assert.ok(mine.every((m) => m.registration.fullName === one.name));
    assert.equal((await session.api("GET", path)).status, 403);
    assert.deepEqual(await statusOf(one.email), ["ACTIVE"]);

    // The passwords are in no table of ours.
    const tables = ["profiles", "participants", "event_registrations", "audit_logs", "notifications"];
    for (const table of tables) {
      const { data, error } = await service.from(table).select("*").order(table === "audit_logs" || table === "notifications" ? "created_at" : "id", { ascending: false }).limit(1000);
      assert.ifError(error);
      for (const { temporaryPassword } of made) assert.ok(!JSON.stringify(data).includes(temporaryPassword), table);
    }
  });

  test("a row that doesn't match a registration makes no account, and says why", async () => {
    const [good, noEmail, cancelled] = [await register(), await register({ email: "" }), await register()];
    await w.admin.api("PATCH", `/api/events/${event.id}/participants/${cancelled.id}`, { registrationStatus: "CANCELLED" });
    const shared = `${randomUUID()}@example.com`;
    const [a, b] = [await register({ email: shared }), await register({ email: shared })];
    const organiser = await register({ email: w.staff.email });
    const rows = [
      { ...good, registrationNumber: "NOT-THERE" }, { ...good, email: `${randomUUID()}@example.com` }, { ...good, name: "Somebody Else" }, { ...good, email: "nonsense" }, { name: good.name }, "junk", null,
      { ...noEmail, email: `${randomUUID()}@example.com` }, cancelled, a, b, organiser, good, good,
    ];
    const answer = await send(rows);
    const expected = [/No registration has this ID/, /different email/, /different name/, /valid email/, /./, /./, /./, /no email/, /No registration has this ID/, /same email/, /same email/, /organiser/];
    expected.forEach((message, i) => {
      assert.equal(answer[i].outcome, "FAILED", `row ${i}`);
      assert.match(answer[i].message, message);
      assert.equal(answer[i].temporaryPassword, undefined);
    });
    assert.deepEqual(answer.slice(12).map((r) => r.outcome), ["CREATED", "DUPLICATE"]);
    assert.deepEqual(await statusOf(shared), ["NONE", "NONE"]);
    const { data: staff } = await service.from("profiles").select("role").eq("id", w.staff.id).single();
    assert.equal(staff.role, "STAFF");
    assert.equal((await w.admin.api("POST", path, { rows: Array(26).fill(good) })).status, 422);
    assert.equal((await w.admin.api("POST", path, { rows: [] })).status, 422);
  });

  test("a second upload makes no second account, and can replace unused passwords", async () => {
    const [used, unused] = [await register(), await register()];
    const first = await send([used, unused]);
    const session = await signIn(used.email, first[0].temporaryPassword);
    assert.ifError((await session.client.auth.updateUser({ password: "my-own-password-1" })).error);

    assert.deepEqual((await send([used, unused])).map((r) => [r.outcome, r.temporaryPassword]), [["DUPLICATE", undefined], ["DUPLICATE", undefined]]);
    assert.ifError((await signIn(unused.email, first[1].temporaryPassword)).error);

    const again = await send([used, unused], { renew: true });
    assert.deepEqual(again.map((r) => r.outcome), ["DUPLICATE", "RENEWED"]);
    assert.ok((await signIn(unused.email, first[1].temporaryPassword)).error);
    assert.ifError((await signIn(used.email, "my-own-password-1")).error);
    assert.equal((await (await signIn(unused.email, again[1].temporaryPassword)).api("GET", "/api/portal/me")).code, "PASSWORD_CHANGE_REQUIRED");
  });

  test("two admins uploading the same list at once make one account for each person", async () => {
    const people = await Promise.all(Array.from({ length: 6 }, () => register()));
    const runs = await Promise.all([send(people), send(people)]);
    for (const [i, { email }] of people.entries()) {
      const working = [];
      for (const run of runs) if (run[i].temporaryPassword && !(await signIn(email, run[i].temporaryPassword)).error) working.push(run[i]);
      assert.equal(runs.filter((run) => run[i].outcome === "CREATED").length, working.length, "a password that was handed out works");
      assert.ok(working.length <= 1);
      const { data } = await service.from("profiles").select("id").eq("email", email);
      assert.equal(data.length, working.length);
    }
    // Whoever was left without by the collision gets one on the next upload.
    await send(people);
    for (const { email } of people) assert.deepEqual(await statusOf(email), ["TEMPORARY"]);
  });

  test("an account that nobody was linked to is replaced, so whoever made it is locked out", async () => {
    const stranger = await person("PARTICIPANT");
    const row = await register({ email: stranger.email });
    const [made] = await send([row]);
    assert.equal(made.outcome, "CREATED");
    assert.ok((await signIn(stranger.email, stranger.password)).error);
    assert.equal((await stranger.api("GET", "/api/portal/me")).status, 401);
  });

  test("a new password for one person", async () => {
    const row = await register();
    const { participantId } = (await list()).find((a) => a.email === row.email);
    assert.equal((await w.admin.api("POST", `${path}/${participantId}/password`, {})).status, 404);
    const [made] = await send([row]);
    const session = await signIn(row.email, made.temporaryPassword);
    assert.ifError((await session.client.auth.updateUser({ password: "my-own-password-1" })).error);
    const reset = await w.admin.api("POST", `${path}/${participantId}/password`, {}, p.accountResultSchema);
    assert.equal(reset.status, 200);
    assert.ok((await direct().auth.signInWithPassword({ email: row.email, password: "my-own-password-1" })).error);
    assert.equal((await session.api("GET", "/api/portal/me")).status, 401);
    assert.equal((await (await signIn(row.email, reset.data.temporaryPassword)).api("GET", "/api/portal/me")).code, "PASSWORD_CHANGE_REQUIRED");
    assert.equal((await w.admin.api("POST", `${path}/nonsense/password`, {})).status, 404);
  });
});
