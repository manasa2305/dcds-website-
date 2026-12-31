import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, describe, test } from "node:test";
import { z } from "zod";
import * as s from "../../src/types/schemas.ts";
import { assign, goodieInput, make, participantInput, passOf, person, service, tally, world } from "./helpers.mjs";

let w, second;
const add = (over) => make(w.admin, `${w.base}/participants`, participantInput(over));
const stock = (over) => make(w.admin, `${w.base}/goodies`, goodieInput(over));
const issue = (who, body) => who.api("POST", `${w.base}/goodies/issue`, body, s.distributionSchema);
before(async () => {
  w = await world();
  second = await person("STAFF");
  await assign(w.admin, second, w.event);
});

describe("attendance", () => {
  const byHand = (who, id, body = { registrationId: id, method: "MANUAL" }) => who.api("POST", `${w.base}/attendance/check-in`, body, s.checkInResultSchema);
  const byQr = (who, body) => who.api("POST", `${w.base}/attendance/scan`, body, s.checkInResultSchema);

  test("by hand: once, recorded under whoever did it", async () => {
    const p = await add();
    const first = (await byHand(w.staff, p.id)).data;
    assert.equal(first.outcome, "CHECKED_IN");
    assert.equal(first.participant.attendance.method, "MANUAL");
    assert.equal(first.participant.attendance.checkedInBy, w.staff.name);
    // The screens call the same ID participantId.
    const again = (await byHand(second, p.id, { participantId: p.id })).data;
    assert.equal(again.outcome, "ALREADY_CHECKED_IN");
    assert.deepEqual(again.participant.attendance, first.participant.attendance);
    assert.equal((await byHand(w.staff, randomUUID())).status, 404);
    assert.equal((await byHand(w.staff, undefined, {})).status, 422);
  });

  test("by QR: valid, repeated, unknown, and from another event", async () => {
    const p = await add();
    const elsewhere = await make(w.admin, `${w.otherBase}/participants`, participantInput());
    const first = (await byQr(w.staff, { qrToken: passOf(p.id) })).data;
    assert.deepEqual([first.outcome, first.participant.id, first.participant.attendance.method], ["CHECKED_IN", p.id, "QR"]);
    assert.equal((await byQr(w.staff, { token: passOf(p.id) })).data.outcome, "ALREADY_CHECKED_IN");
    for (const token of [randomUUID(), p.id, p.registrationNumber, "' or 1=1 --", "\u0000"]) assert.deepEqual((await byQr(w.staff, { token })).data, { outcome: "INVALID", reason: "UNKNOWN_CODE" }, token);
    assert.deepEqual((await byQr(w.staff, { token: passOf(elsewhere.id) })).data, { outcome: "INVALID", reason: "WRONG_EVENT" });
    assert.equal((await service.from("attendance").select("id").eq("registration_id", elsewhere.id)).data.length, 0);
  });

  test("two desks pressing at once make one record", async () => {
    const people = await Promise.all(Array.from({ length: 5 }, () => add()));
    for (const p of people) {
      const token = passOf(p.id);
      const answers = await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? byHand(w.staff, p.id) : byQr(second, { token }))));
      assert.deepEqual(tally(answers.map((a) => a.data.outcome)), { CHECKED_IN: 1, ALREADY_CHECKED_IN: 19 });
      assert.equal(new Set(answers.map((a) => a.data.participant.attendance.checkedInAt)).size, 1);
      assert.equal((await service.from("attendance").select("id").eq("registration_id", p.id)).data.length, 1);
      assert.equal((await service.from("audit_logs").select("id").eq("entity_id", p.id).eq("action", "CHECKED_IN")).data.length, 1);
    }
  });

  test("the list is latest first, with a summary", async () => {
    const { data, json } = await w.staff.api("GET", `${w.base}/attendance`, undefined, z.array(s.attendanceRecordSchema));
    assert.deepEqual(data.map((r) => r.checkedInAt), data.map((r) => r.checkedInAt).sort().reverse());
    assert.equal(json.summary.present, data.length);
    assert.equal(json.summary.pending, json.summary.registered - data.length);
  });
});

describe("goodies", () => {
  const movements = async (id) => (await service.from("inventory_movements").select("movement_type, quantity").eq("goodie_id", id).order("created_at")).data;
  const now = async (id) => (await w.admin.api("GET", `${w.base}/goodies`, undefined, z.array(s.goodieSchema))).data.find((g) => g.id === id);

  test("creating, changing settings, deliveries and corrections", async () => {
    const g = await stock({ name: "Test Shirt", initialStock: 10 });
    assert.deepEqual([g.initialStock, g.totalStock, g.distributed, g.remaining], [10, 10, 0, 10]);
    assert.equal((await w.admin.api("POST", `${w.base}/goodies`, goodieInput({ name: "test shirt" }))).code, "DUPLICATE");
    const edited = await w.admin.api("PATCH", `${w.base}/goodies/${g.id}`, { maxPerParticipant: 3, totalStock: 999 }, s.goodieSchema);
    assert.deepEqual(edited.data, { ...g, maxPerParticipant: 3 });
    const change = (quantity, reason) => w.admin.api("POST", `${w.base}/goodies/${g.id}/stock`, { quantity, reason }, s.goodieSchema);
    assert.equal((await change(5)).data.totalStock, 15);
    assert.equal((await change(-2, "Damaged")).data.remaining, 13);
    assert.equal((await change(-14)).code, "OUT_OF_STOCK");
    assert.equal((await change(0)).status, 422);
    assert.deepEqual(await movements(g.id), [
      { movement_type: "STOCK_IN", quantity: 10 }, { movement_type: "STOCK_IN", quantity: 5 }, { movement_type: "ADJUSTMENT", quantity: -2 },
    ]);
  });

  test("issuing updates the stock, the movements and the history together", async () => {
    const [p, g] = [await add(), await stock({ maxPerParticipant: 2 })];
    const { status, data } = await issue(w.staff, { registrationId: p.id, goodieId: g.id, quantity: 2 });
    assert.equal(status, 201);
    assert.deepEqual([data.participantId, data.goodieName, data.quantity, data.issuedBy], [p.id, g.name, 2, w.staff.name]);
    assert.equal((await now(g.id)).remaining, 8);
    assert.deepEqual((await movements(g.id)).at(-1), { movement_type: "DISTRIBUTION", quantity: -2 });
    for (const path of ["distribution", "distributions"]) {
      const row = (await w.staff.api("GET", `${w.base}/${path}`, undefined, z.array(s.distributionSchema))).data.find((d) => d.id === data.id);
      assert.equal(row.registrationNumber, p.registrationNumber);
    }
  });

  test("refusals: limit, stock, admin-only items, bad quantities", async () => {
    const [p, one, few, special] = [await add(), await stock(), await stock({ initialStock: 1, maxPerParticipant: 5 }), await stock({ staffCanIssue: false })];
    await issue(w.staff, { registrationId: p.id, goodieId: one.id, quantity: 1 });
    assert.deepEqual(await issue(w.staff, { registrationId: p.id, goodieId: one.id, quantity: 1 }).then((r) => [r.status, r.code]), [409, "LIMIT_REACHED"]);
    assert.deepEqual(await issue(w.staff, { registrationId: p.id, goodieId: few.id, quantity: 2 }).then((r) => [r.status, r.code]), [409, "OUT_OF_STOCK"]);
    assert.equal((await issue(w.staff, { registrationId: p.id, goodieId: special.id, quantity: 1 })).status, 403);
    assert.equal((await issue(w.admin, { registrationId: p.id, goodieId: special.id, quantity: 1 })).status, 201);
    for (const quantity of [0, -1, 1.5, "1"]) assert.equal((await issue(w.staff, { registrationId: p.id, goodieId: few.id, quantity })).status, 422, String(quantity));
    assert.equal((await now(few.id)).remaining, 1);
  });

  test("thirty people at once for ten items: ten get one and stock ends at zero", async () => {
    const g = await stock({ initialStock: 10 });
    const people = await Promise.all(Array.from({ length: 30 }, () => add()));
    const answers = await Promise.all(people.map((p, i) => issue(i % 2 ? w.staff : second, { registrationId: p.id, goodieId: g.id, quantity: 1 })));
    assert.deepEqual(tally(answers.map((a) => a.code ?? a.status)), { 201: 10, OUT_OF_STOCK: 20 });
    assert.deepEqual([(await now(g.id)).remaining, (await now(g.id)).distributed], [0, 10]);
    assert.equal((await movements(g.id)).reduce((sum, m) => sum + m.quantity, 0), 0);
  });

  test("one person at two desks at once gets no more than their limit", async () => {
    const [p, g] = [await add(), await stock({ maxPerParticipant: 2 })];
    const answers = await Promise.all(Array.from({ length: 10 }, () => issue(w.staff, { registrationId: p.id, goodieId: g.id, quantity: 1 })));
    assert.deepEqual(tally(answers.map((a) => a.code ?? a.status)), { 201: 2, LIMIT_REACHED: 8 });
  });

  test("the same request sent again issues once", async () => {
    const [p, g] = [await add(), await stock({ maxPerParticipant: 5 })];
    const body = { participantId: p.id, goodieId: g.id, quantity: 1, requestId: randomUUID() };
    const answers = await Promise.all(Array.from({ length: 8 }, () => issue(w.staff, body)));
    assert.deepEqual(tally(answers.map((a) => a.status)), { 200: 7, 201: 1 });
    assert.equal(new Set(answers.map((a) => a.data.id)).size, 1);
    assert.equal((await now(g.id)).remaining, 9);
    assert.equal((await issue(w.staff, { ...body, quantity: 2 })).code, "DUPLICATE");
  });

  describe("by scanning a pass", () => {
    const scan = (who, body) => who.api("POST", `${w.base}/goodies/scan`, body, s.goodieScanResultSchema);

    test("one of the item, once, to whoever holds the pass", async () => {
      const [p, g] = [await add(), await stock()];
      const { status, data } = await scan(w.staff, { token: passOf(p.id), goodieId: g.id, requestId: randomUUID() });
      assert.deepEqual([status, data.outcome, data.present], [200, "ISSUED", false]);
      assert.deepEqual([data.distribution.participantId, data.distribution.goodieName, data.distribution.quantity, data.distribution.issuedBy], [p.id, g.name, 1, w.staff.name]);
      assert.equal((await now(g.id)).remaining, 9);
      assert.deepEqual((await movements(g.id)).at(-1), { movement_type: "DISTRIBUTION", quantity: -1 });
      assert.deepEqual(await scan(second, { token: passOf(p.id), goodieId: g.id, requestId: randomUUID() }).then((r) => [r.status, r.code]), [409, "LIMIT_REACHED"]);
      assert.deepEqual((await service.from("attendance").select("id").eq("registration_id", p.id)).data, [], "it checks nobody in");
      const other = await stock();
      await w.staff.api("POST", `${w.base}/attendance/scan`, { token: passOf(p.id) });
      assert.equal((await scan(w.staff, { token: passOf(p.id), goodieId: other.id })).data.present, true);
    });

    test("a pass that is made up, old or for another event gives nothing out", async () => {
      const [p, g] = [await add(), await stock()];
      const elsewhere = await make(w.admin, `${w.otherBase}/participants`, participantInput());
      const { data: { qr_token } } = await service.from("event_registrations").select("qr_token").eq("id", p.id).single();
      const real = passOf(p.id);
      const cases = [["nonsense", "UNKNOWN_CODE"], ["", "UNKNOWN_CODE"], [real.slice(0, -1) + (real.endsWith("0") ? "1" : "0"), "UNKNOWN_CODE"], [passOf(p.id, 2), "EXPIRED_CODE"], [passOf(p.id, -2), "EXPIRED_CODE"], [qr_token, "EXPIRED_CODE"], [passOf(elsewhere.id), "WRONG_EVENT"]];
      for (const [token, reason] of cases) assert.deepEqual((await scan(w.staff, { token, goodieId: g.id, requestId: randomUUID() })).data, { outcome: "INVALID", reason }, token);
      assert.equal((await now(g.id)).remaining, 10);
    });

    test("stock, admin-only items and missing details are refused as at the desk", async () => {
      const [p, none, special, theirs] = [await add(), await stock({ initialStock: 0 }), await stock({ staffCanIssue: false }), await make(w.admin, `${w.otherBase}/goodies`, goodieInput())];
      const token = passOf(p.id);
      assert.equal((await scan(w.staff, { token, goodieId: none.id })).code, "OUT_OF_STOCK");
      assert.equal((await scan(w.staff, { token, goodieId: special.id })).status, 403);
      assert.equal((await scan(w.admin, { token, goodieId: special.id })).data.outcome, "ISSUED");
      assert.equal((await scan(w.staff, { token, goodieId: theirs.id })).status, 404);
      for (const body of [{ token }, { goodieId: none.id }, { token, goodieId: "x" }]) assert.equal((await scan(w.staff, body)).status, 422);
    });

    test("asking again after a lost answer gives nothing more, even once the pass is old", async () => {
      const [p, q, g] = [await add(), await add(), await stock({ maxPerParticipant: 5 })];
      const requestId = randomUUID();
      const answers = await Promise.all(Array.from({ length: 6 }, () => scan(w.staff, { token: passOf(p.id), goodieId: g.id, requestId })));
      assert.equal(new Set(answers.map((a) => a.data.distribution.id)).size, 1);
      const late = await scan(w.staff, { token: passOf(p.id, 5), goodieId: g.id, requestId });
      assert.equal(late.data.distribution.id, answers[0].data.distribution.id);
      assert.equal((await scan(w.staff, { token: passOf(q.id, 5), goodieId: g.id, requestId })).data.reason, "EXPIRED_CODE", "another's old pass");
      assert.equal((await scan(w.staff, { token: passOf(p.id, 5), goodieId: g.id, requestId: randomUUID() })).data.reason, "EXPIRED_CODE");
      assert.equal((await now(g.id)).remaining, 9);
    });

    test("the database refuses people who don't work on the event", async () => {
      const [p, g, outsider] = [await add(), await stock(), await person("STAFF")];
      const body = { p_event_id: w.event.id, p_token: passOf(p.id), p_goodie_id: g.id };
      for (const db of [outsider.db, (await person("PARTICIPANT")).db]) assert.ok((await db.rpc("issue_goodie_by_qr", body)).error);
      assert.equal((await now(g.id)).remaining, 10);
    });
  });

  test("the table itself refuses negative stock and mixed events", async () => {
    const [p, g] = [await add(), await stock()];
    assert.equal((await service.from("goodies").update({ available_stock: -1 }).eq("id", g.id)).error?.code, "23514");
    const row = { registration_id: p.id, goodie_id: g.id, event_id: w.other.id, quantity: 1, issued_by: w.staff.id };
    assert.equal((await service.from("goodie_issues").insert(row)).error?.code, "23503");
  });

  test("someone who received goodies can't be removed", async () => {
    const [p, g] = [await add(), await stock()];
    await issue(w.staff, { registrationId: p.id, goodieId: g.id });
    assert.equal((await w.admin.api("DELETE", `${w.base}/participants/${p.id}`)).status, 422);
  });
});
