import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { before, describe, test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import * as p from "../../src/types/portal.ts";
import * as s from "../../src/types/schemas.ts";
import { assign, eventInput, make, participant, participantInput, world } from "./helpers.mjs";

const inDays = (n) => new Date(Date.now() + 5.5 * 36e5 + n * 864e5).toISOString().slice(0, 10);
const from = (hours) => new Date(Date.now() + hours * 36e5).toISOString();
const [yesterday, today, tomorrow] = [-1, 0, 1].map(inDays);
const allDay = { startTime: "00:00", endTime: "23:59" };
const sql = (text) => execFileSync("docker", ["exec", "-i", "-e", `PGPASSWORD=${process.env.DB_PASSWORD}`, process.env.DB_CONTAINER, "psql", "-h", "127.0.0.1", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q"], { input: text });

let w, asha;
before(async () => { [w, asha] = await Promise.all([world(), participant()]); });

const create = (over) => make(w.admin, "/api/events", eventInput({ status: "AUTO", ...allDay, ...over }));
const statusOf = async (id) => { const { data } = await w.admin.api("GET", `/api/events/${id}`, undefined, s.eventSchema); return [data.status, data.autoStatus]; };
const settings = async (id, input) => assert.equal((await w.admin.api("PATCH", `/api/ops/events/${id}/portal`, { isPublished: true, ...input }, p.portalSettingsSchema)).status, 200);
const shown = async (id) => { const { data } = await asha.api("GET", `/api/portal/events/${id}`, undefined, p.portalEventSchema); return [data.currentStatus, data.registrationState]; };
const told = async (id) => (await asha.api("GET", "/api/portal/notifications")).data.notifications.filter((n) => n.eventId === id && n.type === "EVENT_STATUS").map((n) => n.title);

describe("events follow their date and times", () => {
  test("upcoming, in progress and completed, also over several days", async () => {
    const cases = [
      [{ date: tomorrow }, "UPCOMING"], [{ date: today }, "LIVE"], [{ date: yesterday }, "COMPLETED"],
      [{ date: yesterday, endDate: tomorrow }, "LIVE"], [{ date: yesterday, endDate: today }, "LIVE"], [{ date: inDays(-3), endDate: yesterday }, "COMPLETED"],
      // The night between two days still belongs to the event.
      [{ date: yesterday, endDate: tomorrow, startTime: "00:00", endTime: "00:01", eveningFrom: "00:01" }, "LIVE"],
    ];
    for (const [over, expected] of cases) assert.deepEqual(await statusOf((await create(over)).id), [expected, true], JSON.stringify(over));
    const rest = eventInput({ date: tomorrow });
    delete rest.status;
    assert.deepEqual(await statusOf((await make(w.admin, "/api/events", rest)).id), ["UPCOMING", true], "without a status it is automatic");
  });

  test("it opens and closes at the very second, without anybody saving it", async () => {
    const event = await create({ date: today });
    await settings(event.id);
    await make(w.admin, `/api/events/${event.id}/participants`, participantInput({ name: asha.name, email: asha.email }));
    sql(`update public.events set start_time = ((now() at time zone 'Asia/Kolkata') + interval '2 seconds')::time, end_time = ((now() at time zone 'Asia/Kolkata') + interval '5 seconds')::time where id = '${event.id}';`);
    assert.deepEqual([await statusOf(event.id), await shown(event.id)], [["UPCOMING", true], ["UPCOMING", "NOT_OPEN"]]);
    await wait(2100);
    assert.deepEqual([await statusOf(event.id), await shown(event.id)], [["LIVE", true], ["LIVE", "CLOSED"]]);
    assert.deepEqual(await told(event.id), ["Event started"]);
    await wait(3100);
    assert.deepEqual([await statusOf(event.id), await shown(event.id)], [["COMPLETED", true], ["COMPLETED", "CLOSED"]]);
    assert.deepEqual((await told(event.id)).sort(), ["Event completed", "Event started"]);
    assert.equal((await told(event.id)).length, 2, "each is told once");
  });

  test("changing the times changes the status, and one chosen by hand wins until it is automatic again", async () => {
    const event = await create({ date: tomorrow });
    const edit = async (input) => { assert.equal((await w.admin.api("PATCH", `/api/events/${event.id}`, input)).status, 200); return statusOf(event.id); };
    assert.deepEqual(await edit({ date: today }), ["LIVE", true]);
    assert.deepEqual(await edit({ status: "COMPLETED" }), ["COMPLETED", false]);
    assert.deepEqual(await edit({ date: yesterday, status: "LIVE" }), ["LIVE", false], "an event that runs over");
    assert.deepEqual(await edit({ status: "AUTO" }), ["COMPLETED", true]);
    assert.deepEqual(await edit({ date: today, status: "CANCELLED" }), ["CANCELLED", false]);
    assert.deepEqual(await edit({ status: "DRAFT" }), ["DRAFT", false]);
  });

  test("the count of events in progress follows them too", async () => {
    // Asked by a staff member, whose figures hold only their own events. An admin's hold every event, also those that the other files are making meanwhile.
    const count = async (...events) => {
      await assign(w.admin, w.staff, ...events);
      return (await w.staff.api("GET", "/api/dashboard/stats")).data.activeEvents;
    };
    assert.equal(await count(w.event), 1);
    const later = await create({ date: tomorrow });
    assert.equal(await count(w.event, later), 1);
    const running = await create({ date: today });
    assert.equal(await count(w.event, later, running), 2);
  });
});

describe("what participants see follows too", () => {
  test("registration opens and closes by its dates, then the event takes over", async () => {
    const event = await create({ date: tomorrow });
    const at = async (input) => { await settings(event.id, input); return shown(event.id); };
    assert.deepEqual(await at({}), ["UPCOMING", "NOT_OPEN"]);
    assert.deepEqual(await at({ registrationOpensAt: from(1), registrationClosesAt: from(2) }), ["UPCOMING", "NOT_OPEN"]);
    assert.deepEqual(await at({ registrationOpensAt: from(-1) }), ["REGISTRATION_OPEN", "OPEN"]);
    assert.deepEqual(await at({ registrationOpensAt: from(-2), registrationClosesAt: from(-1) }), ["REGISTRATION_CLOSED", "CLOSED"]);
    await w.admin.api("PATCH", `/api/events/${event.id}`, { date: today });
    assert.deepEqual(await shown(event.id), ["LIVE", "CLOSED"]);
    const visitor = await asha.api("GET", `/api/public/events/${event.id}`);
    assert.equal(visitor.data.event.currentStatus, "LIVE");
  });

  test("a stage chosen by hand gives way when the event starts, but a pause doesn't", async () => {
    const event = await create({ date: tomorrow });
    await settings(event.id, { portalStatus: "REGISTRATION_OPEN" });
    assert.deepEqual(await shown(event.id), ["REGISTRATION_OPEN", "OPEN"]);
    await w.admin.api("PATCH", `/api/events/${event.id}`, { date: today });
    assert.deepEqual(await shown(event.id), ["LIVE", "CLOSED"]);
    await settings(event.id, { portalStatus: "PAUSED" });
    assert.deepEqual(await shown(event.id), ["PAUSED", "CLOSED"]);
    await w.admin.api("PATCH", `/api/events/${event.id}`, { date: yesterday });
    assert.deepEqual(await shown(event.id), ["COMPLETED", "CLOSED"]);
  });
});
