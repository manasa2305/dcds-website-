import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, describe, test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import * as s from "../../src/types/schemas.ts";
import { goodieInput, make, participantInput, person, service, world } from "./helpers.mjs";

describe("figures", () => {
  // Four registered (and one cancelled), two present, one of them the day before.
  let w, people, shirt, pen;
  before(async () => {
    w = await world();
    people = [];
    for (let i = 0; i < 5; i++) people.push(await make(w.admin, `${w.base}/participants`, participantInput()));
    await w.admin.api("PATCH", `${w.base}/participants/${people[4].id}`, { registrationStatus: "CANCELLED" });
    shirt = await make(w.admin, `${w.base}/goodies`, goodieInput({ name: "Shirt", initialStock: 10 }));
    pen = await make(w.admin, `${w.base}/goodies`, goodieInput({ name: "Pen", initialStock: 20, maxPerParticipant: 2 }));
    for (const p of people.slice(0, 2)) await w.staff.api("POST", `${w.base}/attendance/check-in`, { registrationId: p.id });
    for (const [p, g, quantity] of [[0, shirt, 1], [0, pen, 2], [2, pen, 1]]) await w.staff.api("POST", `${w.base}/goodies/issue`, { registrationId: people[p].id, goodieId: g.id, quantity });
    // 19:00 UTC on the 1st is already the 2nd in India.
    assert.ifError((await service.from("attendance").update({ checked_in_at: "2026-12-01T19:00:00Z" }).eq("registration_id", people[1].id)).error);
    const other = await make(w.admin, `${w.otherBase}/participants`, participantInput());
    await w.admin.api("POST", `${w.otherBase}/attendance/check-in`, { registrationId: other.id });
  });

  test("one event", async () => {
    const { data } = await w.staff.api("GET", `/api/dashboard/stats?eventId=${w.event.id}`, undefined, s.dashboardStatsSchema);
    assert.deepEqual([data.totalParticipants, data.present, data.absent, data.totalStock, data.distributed, data.remaining], [4, 2, 2, 30, 4, 26]);
    assert.equal(data.checkInsOverTime.reduce((sum, slot) => sum + slot.count, 0), 2);
    assert.equal(data.recentCheckIns.length, 2);
    assert.equal(data.recentDistributions.length, 3);
    assert.ok(data.activity.length > 0 && data.activity.every((a) => a.by === w.admin.name && !a.text.includes("undefined")));
  });

  test("overall figures cover only what the caller may see", async () => {
    const { data } = await w.staff.api("GET", "/api/dashboard/stats");
    const { recentActivity, ...figures } = data;
    assert.deepEqual(figures, { totalEvents: 1, activeEvents: 1, totalRegistrations: 4, totalAttendance: 2, attendancePercentage: 50, totalGoodiesStock: 30, totalGoodiesDistributed: 4 });
    assert.ok(recentActivity.length && recentActivity.every((a) => a.eventId === w.event.id));
    assert.ok((await w.admin.api("GET", "/api/dashboard/stats")).data.totalEvents >= 2);
  });

  test("the report and its filters", async () => {
    const report = async (query = "") => (await w.staff.api("GET", `${w.base}/reports${query}`, undefined, s.reportSchema)).data;
    const all = await report();
    assert.deepEqual(all.totals, { totalParticipants: 4, present: 2, absent: 2, goodiesIssued: 4, remainingInventory: 26 });
    assert.deepEqual([all.attendancePercentage, all.participantsWithGoodies, all.rows.length], [50, 2, 4]);
    assert.deepEqual(all.byGoodie.find((g) => g.name === "Pen"), { goodieId: pen.id, name: "Pen", issued: 3, recipients: 2, totalStock: 20, remaining: 17 });
    const day = await report("?date=2026-12-02");
    assert.deepEqual([day.totals.present, day.totals.goodiesIssued], [1, 0]);
    assert.equal((await report("?date=2026-12-01")).totals.present, 0);
    const pens = await report(`?goodieId=${pen.id}&attendance=ABSENT`);
    assert.deepEqual([pens.rows.length, pens.totals.goodiesIssued, pens.totals.remainingInventory], [2, 1, 17]);
    assert.equal((await w.staff.api("GET", `${w.base}/reports?date=yesterday`)).status, 422);
  });

  test("the audit log has every kind of change", async () => {
    const { data, json } = await w.admin.api("GET", `/api/audit-logs?eventId=${w.event.id}&pageSize=200`);
    const actions = new Set(data.map((l) => l.action));
    for (const action of ["EVENT_CREATED", "PARTICIPANT_ADDED", "PARTICIPANT_UPDATED", "GOODIE_CREATED", "CHECKED_IN", "GOODIE_ISSUED", "STAFF_ASSIGNED"]) assert.ok(actions.has(action), action);
    assert.equal(json.pagination.total, data.length);
    const past = await w.admin.api("GET", `/api/audit-logs?eventId=${w.event.id}&page=500`);
    assert.deepEqual([past.status, past.data.length, past.json.pagination.total], [200, 0, data.length]);
    assert.ok(data.every((l) => !l.text.includes("undefined")));
  });
});

describe("staff accounts", () => {
  let w;
  before(async () => { w = await world(); });
  const input = (over) => ({ name: "New Helper", email: `${randomUUID()}@Example.com`, role: "STAFF", assignedEventIds: [w.event.id], ...over });

  test("an admin makes an account that can sign in and see its event", async () => {
    const body = input({ password: randomUUID() });
    const { status, data, json } = await w.admin.api("POST", "/api/staff", body, s.staffMemberSchema);
    assert.equal(status, 201);
    assert.ok(!JSON.stringify(json).includes(body.password));
    assert.deepEqual(data.assignedEventIds, [w.event.id]);
    const signIn = (password) => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } }).auth.signInWithPassword({ email: body.email, password });
    assert.ifError((await signIn(body.password)).error);
    assert.equal((await w.admin.api("POST", "/api/staff", body)).code, "DUPLICATE");
    // A new email, password and list of events.
    const next = { ...body, email: `${randomUUID()}@example.com`, password: randomUUID(), assignedEventIds: [w.other.id] };
    const changed = await w.admin.api("PATCH", `/api/staff/${data.id}`, next, s.staffMemberSchema);
    assert.deepEqual([changed.data.email, changed.data.assignedEventIds], [next.email, [w.other.id]]);
    assert.ok((await signIn(body.password)).error);
  });

  test("what the screen sends today, without a password, makes an account nobody can sign in to yet", async () => {
    const { status, json } = await w.admin.api("POST", "/api/staff", input(), s.staffMemberSchema);
    assert.equal(status, 201);
    assert.match(json.message, /needs a password/);
  });

  test("a failed creation leaves no account behind", async () => {
    const body = input({ assignedEventIds: [randomUUID()] });
    assert.equal((await w.admin.api("POST", "/api/staff", body)).status, 422);
    assert.equal((await service.from("profiles").select("id").eq("email", body.email.toLowerCase())).data.length, 0);
  });

  test("an admin can't remove their own access, and there is always one left", async () => {
    const demote = (by, whom) => by.api("PATCH", `/api/staff/${whom.id}`, { name: whom.name, email: whom.email, role: "STAFF", assignedEventIds: [] });
    assert.equal((await demote(w.admin, w.admin)).status, 422);
    const [a, b] = await Promise.all([person("ADMIN"), person("ADMIN")]);
    const answers = await Promise.all([demote(a, b), demote(b, a)]);
    const [won, lost] = answers.map((r) => r.status).sort();
    assert.equal(won, 200);
    // Whoever is second is no longer an admin. Depending on when that is noticed, they are refused or can't see the other account.
    assert.ok([403, 404].includes(lost), `the second answer was ${lost}`);
  });

  test("the list is there for the settings page", async () => {
    const { data } = await w.admin.api("GET", "/api/staff", undefined, z.array(s.staffMemberSchema));
    assert.deepEqual(data.find((m) => m.id === w.staff.id).assignedEventIds, [w.event.id]);
  });
});
