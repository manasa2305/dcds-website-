import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, describe, test } from "node:test";
import { z } from "zod";
import * as s from "../../src/types/schemas.ts";
import { eventInput, make, participantInput, service, world } from "./helpers.mjs";

let w;
before(async () => { w = await world(); });

describe("events", () => {
  test("an admin creates one and changes only what is sent", async () => {
    const made = await w.admin.api("POST", "/api/events", eventInput({ status: "ACTIVE" }), s.eventSchema);
    assert.equal(made.status, 201);
    assert.equal(made.data.status, "LIVE");
    const { data } = await w.admin.api("PATCH", `/api/events/${made.data.id}`, { venue: "New Hall" }, s.eventSchema);
    assert.deepEqual(data, { ...made.data, venue: "New Hall" });
    assert.equal((await w.admin.api("PATCH", `/api/events/${made.data.id}`, { endTime: "08:00" })).code, "VALIDATION_ERROR");
  });

  test("mistakes are named, and nothing technical leaks", async () => {
    const bad = await w.admin.api("POST", "/api/events", eventInput({ name: " ", capacity: 0 }));
    assert.equal(bad.status, 422);
    assert.deepEqual(bad.json.error.fields.map((f) => f.path), ["name", "capacity"]);
    assert.equal((await w.admin.api("POST", "/api/events", "{not json")).status, 400);
    assert.equal((await w.admin.api("GET", `/api/events/${randomUUID()}`)).status, 404);
    assert.equal((await w.admin.api("GET", "/api/events/nonsense")).status, 404);
  });

  test("lists: all for an admin, assigned ones for staff", async () => {
    const list = z.array(s.eventSchema);
    const all = (await w.admin.api("GET", "/api/events", undefined, list)).data.map((e) => e.id);
    assert.ok(all.includes(w.event.id) && all.includes(w.other.id));
    assert.deepEqual((await w.staff.api("GET", "/api/events", undefined, list)).data.map((e) => e.id), [w.event.id]);
  });
});

describe("participants", () => {
  test("registering gives a code and an unguessable pass", async () => {
    const input = participantInput({ department: "CSE", year: "2" });
    const { status, data } = await w.admin.api("POST", `${w.base}/participants`, input, s.participantSchema);
    assert.equal(status, 201);
    for (const [key, value] of Object.entries(input)) assert.equal(data[key], value);
    assert.match(data.code, /^TSN-\d{3}$/);
    assert.match(data.qrToken, /^[0-9a-f]{64}$/);
    assert.equal(data.attendance, null);
  });

  test("the same registration number or person is refused, without regard to case", async () => {
    const input = participantInput();
    const first = await make(w.admin, `${w.base}/participants`, input);
    for (const again of [
      participantInput({ registrationNumber: input.registrationNumber.toLowerCase() }),
      participantInput({ name: input.name.toUpperCase(), email: input.email.toUpperCase() }),
    ]) {
      const { status, code } = await w.admin.api("POST", `${w.base}/participants`, again);
      assert.deepEqual([status, code], [409, "DUPLICATE"]);
    }
    // Team mates may share one email address.
    await make(w.admin, `${w.base}/participants`, participantInput({ email: input.email }));
    // The same person in another event is one participant with two registrations and two passes.
    const elsewhere = await make(w.admin, `${w.otherBase}/participants`, { ...input, college: "Moved College" });
    assert.notEqual(elsewhere.qrToken, first.qrToken);
    const rows = await service.from("event_registrations").select("participant_id").in("id", [first.id, elsewhere.id]);
    assert.equal(new Set(rows.data.map((row) => row.participant_id)).size, 1);
  });

  test("the same person registered twenty times at once is registered once", async () => {
    const input = participantInput();
    const answers = await Promise.all(Array.from({ length: 20 }, () => w.admin.api("POST", `${w.base}/participants`, input)));
    assert.deepEqual(answers.map((a) => a.status).sort(), [201, ...Array(19).fill(409)]);
  });

  test("email and phone are optional but checked", async () => {
    const bare = await make(w.admin, `${w.base}/participants`, { name: "Only Name", registrationNumber: `BARE-${randomUUID().slice(0, 8)}`, email: "", phone: null });
    assert.deepEqual([bare.email, bare.phone, bare.college], ["", "", ""]);
    for (const bad of [{ email: "nope" }, { phone: "abc" }, { name: "" }, { registrationNumber: "" }])
      assert.equal((await w.admin.api("POST", `${w.base}/participants`, participantInput(bad))).status, 422, JSON.stringify(bad));
  });

  test("editing: partial changes, clearing, duplicates, cancelling", async () => {
    const [a, b] = [await make(w.admin, `${w.base}/participants`, participantInput()), await make(w.admin, `${w.base}/participants`, participantInput())];
    const edit = (id, body) => w.admin.api("PATCH", `${w.base}/participants/${id}`, body, s.participantSchema);
    assert.deepEqual((await edit(a.id, { college: "New" })).data, { ...a, college: "New" });
    assert.equal((await edit(a.id, { phone: "" })).data.phone, "");
    assert.equal((await edit(a.id, { registrationNumber: b.registrationNumber })).code, "DUPLICATE");
    assert.equal((await edit(a.id, { name: b.name, email: b.email })).code, "DUPLICATE");
    assert.equal((await edit(a.id, { registrationStatus: "CANCELLED" })).data.registrationStatus, "CANCELLED");
    assert.ok(!(await w.admin.api("GET", `${w.base}/participants`)).data.some((p) => p.id === a.id));
    assert.equal((await w.staff.api("POST", `${w.base}/attendance/scan`, { token: a.qrToken })).code, "VALIDATION_ERROR");
  });

  test("correcting someone's details can join them to who they are in another event", async () => {
    const known = await make(w.admin, `${w.otherBase}/participants`, participantInput());
    const typo = await make(w.admin, `${w.base}/participants`, participantInput({ name: known.name }));
    assert.equal((await w.admin.api("PATCH", `${w.base}/participants/${typo.id}`, { email: known.email })).status, 200);
    const rows = await service.from("event_registrations").select("participant_id").in("id", [known.id, typo.id]);
    assert.equal(new Set(rows.data.map((row) => row.participant_id)).size, 1);
    assert.equal((await service.from("participants").select("id").eq("email", typo.email)).data.length, 0);
  });

  test("removing is only for people with no history", async () => {
    const p = await make(w.admin, `${w.base}/participants`, participantInput());
    assert.equal((await w.admin.api("DELETE", `${w.base}/participants/${p.id}`)).status, 204);
    assert.equal((await w.admin.api("GET", `${w.base}/participants/${p.id}`)).status, 404);
    const came = await make(w.admin, `${w.base}/participants`, participantInput());
    await w.admin.api("POST", `${w.base}/attendance/check-in`, { registrationId: came.id });
    assert.equal((await w.admin.api("DELETE", `${w.base}/participants/${came.id}`)).status, 422);
  });
});

describe("many participants", () => {
  let base, big;
  before(async () => {
    big = await make(w.admin, "/api/events", eventInput({ name: "Big One", capacity: 1500 }));
    base = `/api/events/${big.id}`;
  });

  test("an import adds the good rows and explains the others", async () => {
    const rows = Array.from({ length: 1200 }, (_, i) => participantInput({ name: `Bulk ${i + 1}`, registrationNumber: `BULK${i + 1}` }));
    rows[4] = { ...rows[4], email: "broken" };
    rows[9] = { ...rows[9], registrationNumber: "bulk1" };
    rows[19] = { ...participantInput(), name: "50%_off, (Discount)", registrationNumber: "ODD1" };
    const { data } = await w.admin.api("POST", `${base}/participants/import`, { participants: [...rows, null] }, s.importResultSchema);
    assert.deepEqual([data.total, data.imported, data.failed], [1201, 1198, 3]);
    assert.deepEqual(data.skipped.map(({ row, code }) => [row, code]), [[5, "VALIDATION_ERROR"], [10, "DUPLICATE"], [1201, "VALIDATION_ERROR"]]);
    const again = await w.admin.api("POST", `${base}/participants/import`, { participants: rows.slice(0, 3) });
    assert.deepEqual([again.data.imported, again.data.failed], [0, 3]);
  });

  test("the whole list comes back past Supabase's 1,000-row limit, in order", async () => {
    const { data } = await w.admin.api("GET", `${base}/participants`, undefined, z.array(s.participantSchema));
    assert.equal(data.length, 1198);
    assert.deepEqual(data.slice(0, 4).map((p) => p.name), ["Bulk 1", "Bulk 2", "Bulk 3", "Bulk 4"]);
    assert.equal(new Set(data.map((p) => p.code)).size, 1198);
  });

  test("pages, search and the attendance filter", async () => {
    const list = (query) => w.admin.api("GET", `${base}/participants?${new URLSearchParams(query)}`, undefined, z.array(s.participantSchema));
    const second = await list({ page: 2, pageSize: 100 });
    assert.equal(second.data.length, 100);
    assert.deepEqual(second.json.pagination, { page: 2, pageSize: 100, total: 1198, totalPages: 12 });
    assert.deepEqual(await list({ page: 99, pageSize: 100 }).then((r) => [r.status, r.data.length, r.json.pagination.total]), [200, 0, 1198]);
    const person = second.data[0];
    for (const search of [person.email, `BULK ${person.name.split(" ")[1]}`, person.registrationNumber.toLowerCase(), person.code])
      assert.ok((await list({ search })).data.some((p) => p.id === person.id), search);
    assert.equal((await list({ search: "9876543210", pageSize: 5 })).json.pagination.total, 1198);
    for (const search of ["50%_off,", "(discount)"]) assert.equal((await list({ search })).data.length, 1, search);
    assert.equal((await list({ search: "%" })).data.length, 1);
    await w.admin.api("POST", `${base}/attendance/check-in`, { registrationId: person.id });
    assert.deepEqual((await list({ attendance: "PRESENT" })).data.map((p) => p.id), [person.id]);
    assert.equal((await list({ attendance: "ABSENT", pageSize: 1 })).json.pagination.total, 1197);
    assert.equal((await list({ page: 0 })).status, 422);
  });

  test("capacity holds, for single registrations and imports", async () => {
    const small = await make(w.admin, "/api/events", eventInput({ capacity: 3 }));
    const { data } = await w.admin.api("POST", `/api/events/${small.id}/participants/import`, { participants: [participantInput(), participantInput()] });
    assert.equal(data.imported, 2);
    const answers = await Promise.all(Array.from({ length: 5 }, () => w.admin.api("POST", `/api/events/${small.id}/participants`, participantInput())));
    assert.deepEqual(answers.map((a) => a.status).sort(), [201, 409, 409, 409, 409]);
    assert.equal(answers.find((a) => a.status === 409).code, "LIMIT_REACHED");
  });
});
