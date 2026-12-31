import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { before, describe, test } from "node:test";
import * as s from "../../src/types/schemas.ts";
import { api, assign, direct, eventInput, goodieInput, make, participantInput, person, service, world } from "./helpers.mjs";

let w, mine, theirs, gift, otherGift;
before(async () => {
  w = await world();
  mine = await make(w.admin, `${w.base}/participants`, participantInput());
  theirs = await make(w.admin, `${w.otherBase}/participants`, participantInput());
  gift = await make(w.admin, `${w.base}/goodies`, goodieInput());
  otherGift = await make(w.admin, `${w.otherBase}/goodies`, goodieInput());
});

/** Every endpoint, with whether staff assigned to the event may use it. */
const endpoints = (base, p, g) => [
  ["GET", base, true], ["PATCH", base, false, { venue: "Changed" }],
  ["GET", `${base}/participants`, true], ["POST", `${base}/participants`, false, participantInput()],
  ["GET", `${base}/participants/${p.id}`, true], ["PATCH", `${base}/participants/${p.id}`, false, { college: "Changed" }], ["DELETE", `${base}/participants/${p.id}`, false],
  ["POST", `${base}/participants/import`, false, { participants: [participantInput()] }],
  ["GET", `${base}/attendance`, true], ["POST", `${base}/attendance/check-in`, true, { registrationId: p.id }], ["POST", `${base}/attendance/scan`, true, { qrToken: "nonsense" }],
  ["GET", `${base}/goodies`, true], ["POST", `${base}/goodies`, false, goodieInput()], ["PATCH", `${base}/goodies/${g.id}`, false, { lowStockAt: 1 }],
  ["POST", `${base}/goodies/${g.id}/stock`, false, { quantity: 1 }], ["POST", `${base}/goodies/issue`, true, { registrationId: p.id, goodieId: g.id, quantity: 1 }], ["POST", `${base}/goodies/scan`, true, { token: "nonsense", goodieId: g.id }],
  ["GET", `${base}/distribution`, true], ["GET", `${base}/distributions`, true], ["GET", `${base}/reports`, true],
  ["GET", `/api/dashboard/stats?eventId=${base.split("/").pop()}`, true],
];
const global = [
  ["GET", "/api/session", true], ["GET", "/api/events", true], ["GET", "/api/dashboard/stats", true],
  ["POST", "/api/events", false, eventInput()], ["GET", "/api/staff", false], ["GET", "/api/audit-logs", false],
  ["POST", "/api/staff", false, { name: "X", email: "x@example.com", role: "ADMIN", assignedEventIds: [] }],
];

describe("signing in", () => {
  test("every endpoint answers 401 without a session, or with a forged one", async () => {
    const forged = `${w.admin.token.split(".").slice(0, 2).join(".")}.${"A".repeat(43)}`;
    for (const [method, path, , body] of [...global, ...endpoints(w.base, mine, gift)])
      for (const token of [undefined, "nonsense", forged]) assert.equal((await api(token)(method, path, body)).status, 401, `${method} ${path}`);
  });

  test("the session gives the profile and events from the database", async () => {
    const { data } = await w.staff.api("GET", "/api/session", undefined, s.sessionUserSchema);
    assert.deepEqual(data, { id: w.staff.id, name: w.staff.name, email: w.staff.email, role: "STAFF", assignedEventIds: [w.event.id] });
  });

  test("session cookies work as well as a bearer token", async () => {
    const value = `base64-${Buffer.from(JSON.stringify(w.staff.session)).toString("base64url")}`;
    const pieces = value.match(/.{1,3000}/g);
    const name = "sb-127-auth-token";
    const cookie = pieces.map((piece, i) => `${pieces.length > 1 ? `${name}.${i}` : name}=${piece}`).join("; ");
    const answer = await fetch(`${process.env.API_URL}/api/session`, { headers: { cookie } });
    assert.equal(answer.status, 200);
    assert.equal((await answer.json()).data.id, w.staff.id);
    const page = (headers) => fetch(`${process.env.API_URL}/ops/dashboard`, { headers, redirect: "manual" });
    assert.equal((await page({ cookie })).status, 200);
    const away = await page({});
    assert.equal(away.status, 307);
    assert.match(away.headers.get("location"), /\/ops\/login$/);
  });

  test("a session stops working at once after signing out or being deleted", async () => {
    const [leaver, deleted] = await Promise.all([person("STAFF"), person("STAFF")]);
    assert.ifError((await service.auth.admin.signOut(leaver.token, "local")).error);
    assert.equal((await leaver.api("GET", "/api/session")).status, 401);
    assert.ifError((await service.auth.admin.deleteUser(deleted.id)).error);
    assert.equal((await deleted.api("GET", "/api/session")).status, 401);
  });
});

describe("roles and assignment", () => {
  test("staff can't use admin endpoints, even in their own event", async () => {
    for (const [method, path, allowed, body] of [...global, ...endpoints(w.base, mine, gift)]) if (!allowed) assert.equal((await w.staff.api(method, path, body)).status, 403, `${method} ${path}`);
  });

  test("staff can't reach another event by changing the ID", async () => {
    for (const [method, path, , body] of endpoints(w.otherBase, theirs, otherGift)) assert.equal((await w.staff.api(method, path, body)).status, 403, `${method} ${path}`);
    for (const id of [randomUUID(), "nonsense"]) assert.equal((await w.staff.api("GET", `/api/events/${id}`)).status, 403);
  });

  test("records of another event can't be used through one's own", async () => {
    for (const [method, path, body] of [
      ["GET", `${w.base}/participants/${theirs.id}`], ["POST", `${w.base}/attendance/check-in`, { registrationId: theirs.id }],
      ["POST", `${w.base}/goodies/issue`, { registrationId: theirs.id, goodieId: gift.id }], ["POST", `${w.base}/goodies/issue`, { registrationId: mine.id, goodieId: otherGift.id }],
    ]) assert.equal((await w.staff.api(method, path, body)).status, 404, `${method} ${path}`);
  });

  test("staff use every endpoint they need, and an admin uses them all", async () => {
    for (const caller of [w.staff, w.admin]) {
      const p = await make(w.admin, `${w.base}/participants`, participantInput());
      for (const [method, path, allowed, body] of endpoints(w.base, p, gift)) {
        if (method === "DELETE" || (caller === w.staff && !allowed)) continue;
        const { status } = await caller.api(method, path, body);
        assert.ok(status === 200 || status === 201, `${method} ${path} answered ${status}`);
      }
    }
  });

  test("being unassigned or demoted takes effect on the next request", async () => {
    const [member, second] = await Promise.all([person("STAFF"), person("ADMIN")]);
    await assign(w.admin, member, w.event);
    assert.equal((await member.api("GET", w.base)).status, 200);
    await assign(w.admin, member);
    assert.equal((await member.api("GET", w.base)).status, 403);
    assert.equal((await second.api("GET", "/api/staff")).status, 200);
    await assign(w.admin, second);
    assert.equal((await second.api("GET", "/api/staff")).status, 403);
  });
});

describe("going to Supabase directly with the public key", () => {
  const tables = ["profiles", "events", "participants", "event_registrations", "attendance", "goodies", "goodie_issues", "event_staff", "inventory_movements", "audit_logs"];
  const views = ["event_details", "registration_details", "issue_details", "audit_details"];

  test("signed-out people read nothing", async () => {
    for (const name of [...tables, ...views]) assert.ok((await direct().from(name).select("*").limit(1)).error, name);
  });

  test("staff read only their own event", async () => {
    await w.admin.api("POST", `${w.otherBase}/attendance/check-in`, { registrationId: theirs.id });
    await w.admin.api("POST", `${w.otherBase}/goodies/issue`, { registrationId: theirs.id, goodieId: otherGift.id });
    for (const name of ["event_registrations", "attendance", "goodies", "goodie_issues", "registration_details", "issue_details", "audit_logs", "audit_details"]) {
      const all = await w.staff.db.from(name).select("event_id");
      assert.ifError(all.error);
      assert.ok(all.data.length > 0, `${name} has something to read`);
      assert.deepEqual([...new Set(all.data.map((row) => row.event_id))], [w.event.id], name);
      assert.ok((await w.admin.db.from(name).select("event_id").eq("event_id", w.other.id)).data.length > 0, `${name} has something hidden`);
    }
    assert.deepEqual((await w.staff.db.from("events").select("id")).data, [{ id: w.event.id }]);
    assert.deepEqual((await w.staff.db.from("event_details").select("id")).data, [{ id: w.event.id }]);
    assert.deepEqual((await w.staff.db.from("profiles").select("id")).data, [{ id: w.staff.id }]);
    assert.deepEqual((await w.staff.db.from("event_staff").select("staff_user_id")).data, [{ staff_user_id: w.staff.id }]);
    assert.deepEqual((await w.staff.db.from("inventory_movements").select("id")).data, []);
    assert.deepEqual((await w.staff.db.from("audit_logs").select("id").eq("entity_type", "event_staff")).data, []);
    assert.deepEqual((await w.staff.db.from("participants").select("id").eq("email", theirs.email)).data, []);
    assert.equal((await w.staff.db.from("participants").select("id").eq("email", mine.email)).data.length, 1);
  });

  test("nobody writes to a table, not even an admin", async () => {
    for (const caller of [w.staff, w.admin])
      for (const name of tables) {
        assert.equal((await caller.db.from(name).insert({})).error?.code, "42501", `insert ${name}`);
        assert.equal((await caller.db.from(name).update({ id: randomUUID() }).eq("id", randomUUID())).error?.code, "42501", `update ${name}`);
        assert.equal((await caller.db.from(name).delete().eq("id", randomUUID())).error?.code, "42501", `delete ${name}`);
      }
  });

  test("staff can't give themselves a role or an event", async () => {
    assert.ok((await w.staff.db.from("profiles").update({ role: "ADMIN" }).eq("id", w.staff.id)).error);
    assert.equal((await w.staff.db.rpc("set_staff", { p_user_id: w.staff.id, p_name: "X", p_role: "ADMIN", p_event_ids: [] })).error?.hint, "FORBIDDEN");
    assert.ifError((await w.staff.db.auth.getUser(w.staff.token)).error);
    // What people may change about themselves in Supabase Auth has no effect on the role.
    const answer = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/user`, {
      method: "PUT", headers: { Authorization: `Bearer ${w.staff.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ data: { role: "ADMIN", user_role: "ADMIN" } }),
    });
    assert.equal(answer.status, 200);
    assert.equal((await w.staff.api("GET", "/api/session")).data.role, "STAFF");
  });

  test("a new account is a participant, whatever its details say, and gets into nothing here", async () => {
    const input = { email: `${randomUUID()}@example.com`, password: randomUUID() };
    assert.equal((await direct().auth.signUp({ ...input, options: { data: { role: "ADMIN" } } })).error?.code, "signup_disabled");
    assert.ifError((await service.auth.admin.createUser({ ...input, email_confirm: true, user_metadata: { role: "ADMIN", full_name: "Stranger" } })).error);
    const { data, error } = await direct().auth.signInWithPassword(input);
    assert.ifError(error);
    const stranger = api(data.session.access_token);
    for (const path of ["/api/session", "/api/events", "/api/dashboard/stats", w.base]) assert.equal((await stranger("GET", path)).status, 403, path);
  });

  test("the database functions check the caller themselves", async () => {
    const e = w.other.id;
    const calls = [
      ["create_event", { p_input: eventInput() }], ["update_event", { p_event_id: w.event.id, p_input: {} }],
      ["register_participant", { p_event_id: w.event.id, p_input: participantInput() }], ["import_participants", { p_event_id: w.event.id, p_rows: [] }],
      ["update_registration", { p_event_id: w.event.id, p_registration_id: mine.id, p_input: {} }], ["remove_registration", { p_event_id: w.event.id, p_registration_id: mine.id }],
      ["create_goodie", { p_event_id: w.event.id, p_input: goodieInput() }], ["update_goodie", { p_event_id: w.event.id, p_goodie_id: gift.id, p_input: {} }],
      ["adjust_stock", { p_event_id: w.event.id, p_goodie_id: gift.id, p_quantity: 5 }],
      ["check_in", { p_event_id: e, p_registration_id: theirs.id }], ["check_in_by_qr", { p_event_id: e, p_token: "EO-X" }],
      ["issue_goodie", { p_event_id: e, p_registration_id: theirs.id, p_goodie_id: otherGift.id, p_quantity: 1 }],
    ];
    for (const [name, args] of calls) {
      assert.equal((await w.staff.db.rpc(name, args)).error?.hint, "FORBIDDEN", `staff: ${name}`);
      assert.equal((await direct().rpc(name, args)).error?.code, "42501", `signed out: ${name}`);
    }
    assert.ok((await w.staff.db.schema("private").rpc("log", {})).error);
  });
});

test("the service-role key and its name are not in anything the browser downloads", () => {
  const folder = join(import.meta.dirname, "../../.next/static");
  assert.ok(existsSync(folder), "the site is built");
  let read = 0;
  for (const file of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    const text = readFileSync(join(file.parentPath, file.name), "latin1");
    read++;
    assert.ok(!text.includes(process.env.SUPABASE_SERVICE_ROLE_KEY) && !text.includes("SERVICE_ROLE"), file.name);
  }
  assert.ok(read > 10);
});
