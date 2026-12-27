import assert from "node:assert/strict";
import { before, describe, test } from "node:test";
import { z } from "zod";
import * as p from "../../src/types/portal.ts";
import * as s from "../../src/types/schemas.ts";
import { assign, direct, eventInput, make, participant, participantInput, passOf, person, service, tally } from "./helpers.mjs";

/** A day in India, counted from today. */
const day = (n) => new Date(Date.now() + n * 864e5 + 5.5 * 36e5).toISOString().slice(0, 10);
const morning = (n) => ({ day: n, slot: "MORNING" });
const evening = (n) => ({ day: n, slot: "EVENING" });
const refused = (answer, words) => {
  assert.deepEqual([answer.status, answer.code], [422, "VALIDATION_ERROR"], JSON.stringify(answer.json));
  assert.match(answer.json.error.message, words);
};
let admin, staff, asha;
/** With an organiser at it, and in the portal. */
const event = async (over) => {
  const made = await make(admin, "/api/events", eventInput(over));
  await service.from("event_staff").insert({ event_id: made.id, staff_user_id: staff.id }).throwOnError();
  assert.equal((await admin.api("PATCH", `/api/ops/events/${made.id}/portal`, { isPublished: true })).status, 200);
  return { ...made, base: `/api/events/${made.id}`, portal: `/api/portal/events/${made.id}` };
};
const add = (e, who) => make(admin, `${e.base}/participants`, participantInput(who && { name: who.name, email: who.email }));
const byHand = (e, person, session, who = staff) => who.api("POST", `${e.base}/attendance/check-in`, { registrationId: person.id, session }, s.checkInResultSchema);
const scan = (e, token, session) => staff.api("POST", `${e.base}/attendance/scan`, { token, session }, s.checkInResultSchema);
const change = (e, body) => admin.api("PATCH", e.base, body, s.eventSchema);

before(async () => {
  [admin, staff, asha] = await Promise.all([person("ADMIN"), person("STAFF"), participant({ name: "Asha Rao" })]);
  await assign(admin, staff);
});

describe("live passes", () => {
  let e, mine, other;
  before(async () => {
    [e, other] = [await event({ date: day(0) }), await event({ date: day(0) })];
    mine = await add(e, asha);
    await add(other, asha);
  });

  test("a participant gets their own, and it checks them in", async () => {
    const { data } = await asha.api("GET", `${e.portal}/pass`, undefined, p.passSchema);
    assert.match(data.code, /^EO-[0-9A-F]{32}-\d+-[0-9A-F]{24}$/);
    assert.ok(data.refreshInMs > 0 && data.refreshInMs <= 20_000 && data.validForMs - data.refreshInMs === 20_000);
    const first = (await scan(e, data.code)).data;
    assert.deepEqual([first.outcome, first.session, first.participant.id], ["CHECKED_IN", morning(1), mine.id]);
    assert.equal((await scan(e, data.code)).data.outcome, "ALREADY_CHECKED_IN");
    assert.deepEqual((await scan(other, data.code)).data, { outcome: "INVALID", reason: "WRONG_EVENT" });
  });

  test("it changes, and an old one stops working", async () => {
    const who = await add(e);
    assert.notEqual(passOf(who.id), passOf(who.id, 1));
    for (const ago of [2, 3, 5000, -2]) assert.deepEqual((await scan(e, passOf(who.id, ago))).data, { outcome: "INVALID", reason: "EXPIRED_CODE" }, String(ago));
    assert.deepEqual((await service.from("attendance").select("id").eq("registration_id", who.id)).data, []);
    assert.equal((await scan(e, passOf(who.id))).data.outcome, "CHECKED_IN");
  });

  test("the passes from before, which never changed, are told apart and refused", async () => {
    const { data } = await service.from("event_registrations").select("qr_token").eq("id", mine.id).single();
    assert.deepEqual((await scan(e, data.qr_token)).data, { outcome: "INVALID", reason: "EXPIRED_CODE" });
  });

  test("changing any part makes it worthless", async () => {
    const [target, own] = [await add(e), passOf(mine.id)];
    const [, , window, mark] = own.split("-");
    const id = target.id.replaceAll("-", "").toUpperCase();
    for (const token of [`EO-${id}-${window}-${mark}`, own.replace(window, String(Number(window) + 1)), own.slice(0, -1) + (own.endsWith("0") ? "1" : "0"), own.toLowerCase(), `${own}0`, `EO-${id}-${window}`, `EO-${id}-999999999999-${mark}`])
      assert.deepEqual((await scan(e, token)).data, { outcome: "INVALID", reason: "UNKNOWN_CODE" }, token);
  });

  test("nobody gets another's, or what makes them", async () => {
    const bala = await participant();
    assert.equal((await bala.api("GET", `${e.portal}/pass`)).status, 404);
    for (const who of [staff, admin]) assert.equal((await who.api("GET", `${e.portal}/pass`)).status, 403);
    assert.equal((await fetch(`${process.env.API_URL}${e.portal}/pass`)).status, 401);
    assert.equal((await direct().rpc("my_pass", { p_event_id: e.id })).error?.code, "42501");
    assert.equal((await staff.db.rpc("my_pass", { p_event_id: e.id })).error?.hint, "FORBIDDEN");
    for (const db of [asha.db, staff.db, admin.db, service]) {
      assert.ok((await db.schema("private").from("pass_key").select("*")).error);
      assert.ok((await db.schema("private").rpc("pass_code", { p_registration_id: mine.id, p_window: 1 })).error);
    }
    const { data } = await asha.api("GET", `${e.portal}/registration`, undefined, p.registrationSchema);
    assert.ok(data.ticketReady && !("qrToken" in data));
  });
});

describe("events of several days", () => {
  test("the days are set, changed and cleared", async () => {
    const e = await event({ date: day(3), endDate: day(4), eveningFrom: "15:30" });
    assert.deepEqual([e.date, e.endDate, e.eveningFrom], [day(3), day(4), "15:30"]);
    assert.equal((await change(e, { venue: "New Hall" })).data.endDate, day(4), "left alone when not sent");
    assert.equal((await change(e, { endDate: day(3) })).data.endDate, null, "the same day is one day");
    assert.equal((await change(e, { endDate: day(6) })).data.endDate, day(6));
    refused(await change(e, { date: day(7) }), /before the first/);
    refused(await change(e, { eveningFrom: "08:00" }), /after the event starts/);
    assert.equal((await admin.api("POST", "/api/events", eventInput({ date: day(3), endDate: day(2) }))).status, 422);
    assert.equal((await change(e, { endDate: null })).data.endDate, null);
    assert.equal((await staff.api("PATCH", e.base, { endDate: day(9) })).status, 403);
    assert.deepEqual([(await make(admin, "/api/events", eventInput())).endDate], [null]);
  });

  test("the portal shows the event's own last day", async () => {
    const e = await event({ date: day(3), endDate: day(4) });
    assert.equal((await asha.api("GET", e.portal, undefined, p.portalEventSchema)).data.endDate, day(4));
    await change(e, { endDate: null });
    assert.equal((await asha.api("GET", e.portal)).data.endDate, null);
  });

  test("attendance is taken each morning and each evening, once each", async () => {
    const e = await event({ date: day(-1), endDate: day(0) });
    const mine = await add(e, asha);
    const sessions = [morning(1), evening(1), morning(2), evening(2)];
    for (const [i, session] of sessions.entries()) {
      const first = (i % 2 ? await byHand(e, mine, session) : await scan(e, passOf(mine.id), session)).data;
      assert.deepEqual([first.outcome, first.session, first.participant.checkIns.length], ["CHECKED_IN", session, i + 1]);
      assert.equal((await byHand(e, mine, session)).data.outcome, "ALREADY_CHECKED_IN");
    }
    const { data } = await staff.api("GET", `${e.base}/attendance`, undefined, z.array(s.attendanceRecordSchema));
    assert.deepEqual(data.map((r) => `${r.day}${r.slot}`).sort(), sessions.map((x) => `${x.day}${x.slot}`).sort());
    const { data: seen } = await asha.api("GET", `${e.portal}/registration`, undefined, p.registrationSchema);
    assert.deepEqual(seen.checkIns.map(({ day, slot }) => ({ day, slot })), sessions);
    assert.equal(seen.checkedInAt, seen.checkIns[0].checkedInAt);
  });

  test("twenty at once for one session make one record", async () => {
    const e = await event({ date: day(0), endDate: day(1) });
    const who = await add(e);
    const answers = await Promise.all(Array.from({ length: 20 }, () => byHand(e, who, morning(1))));
    assert.deepEqual(tally(answers.map((a) => a.data.outcome)), { CHECKED_IN: 1, ALREADY_CHECKED_IN: 19 });
  });

  test("the clock chooses when nobody does", async () => {
    // Evening attendance begins a minute after midnight, or a minute before the next: never near now.
    const early = await event({ date: day(-1), endDate: day(1), startTime: "00:00", endTime: "23:59", eveningFrom: "00:01" });
    const late = await event({ date: day(-1), endDate: day(1), startTime: "00:00", endTime: "23:59", eveningFrom: "23:59" });
    const over = await event({ date: day(-5), endDate: day(-3) });
    const ahead = await event({ date: day(5), endDate: day(6) });
    for (const [e, session] of [[early, evening(2)], [late, morning(2)], [over, evening(3)], [ahead, morning(1)]]) assert.deepEqual((await byHand(e, await add(e))).data.session, session);
  });

  test("not on a day that hasn't come, or a time the event doesn't have", async () => {
    const e = await event({ date: day(0), endDate: day(1) });
    const single = await event({ date: day(0) });
    const [who, alone] = [await add(e), await add(single)];
    refused(await byHand(e, who, morning(2)), /hasn't started/);
    refused(await byHand(e, who, morning(3)), /no attendance at that time/);
    refused(await byHand(single, alone, evening(1)), /no attendance at that time/);
    refused(await byHand(single, alone, morning(2)), /no attendance at that time/);
    assert.equal((await byHand(e, who, { day: 1, slot: "NOON" })).status, 422);
    refused(await scan(e, passOf(who.id), morning(2)), /hasn't started/);
  });

  test("days with attendance can't be cut off, but the event can move", async () => {
    const e = await event({ date: day(-1), endDate: day(0) });
    const who = await add(e);
    await byHand(e, who, morning(2));
    refused(await change(e, { endDate: null }), /already taken/);
    const moved = await change(e, { date: day(0), endDate: day(2) });
    assert.equal(moved.status, 200);
    const { data } = await admin.api("GET", `${e.base}/participants/${who.id}`, undefined, s.participantSchema);
    assert.deepEqual(data.checkIns.map((c) => c.day), [2]);
    const evenings = await event({ date: day(0), endDate: day(1) });
    await byHand(evenings, await add(evenings), evening(1));
    refused(await change(evenings, { endDate: null }), /already taken/);
  });

  test("figures count people, and the report has every session", async () => {
    const e = await event({ date: day(-1), endDate: day(0) });
    const [a, b] = [await add(e), await add(e)];
    for (const session of [morning(1), evening(1), morning(2)]) await byHand(e, a, session);
    const { data: stats } = await staff.api("GET", `/api/dashboard/stats?eventId=${e.id}`, undefined, s.dashboardStatsSchema);
    assert.deepEqual([stats.totalParticipants, stats.present, stats.recentCheckIns.length], [2, 1, 3]);
    assert.equal((await admin.api("GET", e.base)).data.presentCount, 1);
    const { data: list } = await admin.api("GET", `${e.base}/participants`, undefined, z.array(s.participantSchema));
    assert.equal(list.length, 2, "one row for each person");
    const { data: report } = await admin.api("GET", `${e.base}/reports`, undefined, s.reportSchema);
    assert.deepEqual([report.totals.present, report.totals.absent], [1, 1]);
    assert.deepEqual([a, b].map(({ id }) => report.rows.find((r) => r.participantId === id).checkIns.length), [3, 0]);
    const { data: log } = await admin.api("GET", `/api/audit-logs?eventId=${e.id}`);
    assert.ok(log.some((row) => /day 1 evening/.test(JSON.stringify(row))));
  });
});
