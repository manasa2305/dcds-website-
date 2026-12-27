/** Support tickets: writing them, answering them, who sees what, files, emails and what admins can set. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, describe, test } from "node:test";
import * as s from "../../src/types/support.ts";
import * as p from "../../src/types/portal.ts";
import { api, direct, files, participant, person, service } from "./helpers.mjs";

const mine = "/api/portal/support";
const desk = "/api/ops/support";
let admin, agent, other, categories, payments, technical;
const category = (name) => categories.find((c) => c.name === name);
before(async () => {
  [admin, agent, other] = await Promise.all([person("ADMIN"), person("STAFF"), person("STAFF")]);
  categories = (await admin.api("GET", `${desk}/categories`, undefined, s.supportCategorySchema.array())).data;
  payments = category("Payments & Refunds");
  technical = category("Technical Issues");
  assert.equal((await admin.api("PATCH", `${desk}/agents/${agent.id}`, { categoryIds: [payments.id] })).status, 200);
});

const answersFor = (cat) => Object.fromEntries(cat.fields.map((f) => [f.id, { TEXT: "Text", LONG_TEXT: "Some text", EMAIL: "a@example.com", NUMBER: "250.50", DATE: "2026-12-20", SELECT: f.options[0] }[f.type]]));
const input = (who, cat = payments, over = {}) => ({ requestId: randomUUID(), categoryId: cat.id, subject: "Paid twice", description: "The money left my account two times.", contactEmail: who.email, answers: answersFor(cat), ...over });
async function open(who, cat, over) {
  const answer = await who.api("POST", `${mine}/tickets`, input(who, cat, over), s.ticketSchema);
  assert.equal(answer.status, 201, JSON.stringify(answer.json));
  return answer.data;
}
const reply = (who, id, message = "Here is more.", requestId = randomUUID()) => who.api("POST", `${mine}/tickets/${id}/messages`, { requestId, message });
const answer = (who, id, over = {}) => who.api("POST", `${desk}/tickets/${id}/messages`, { requestId: randomUUID(), message: "We are looking at it.", ...over });
const view = async (who, id) => (await who.api("GET", `${mine}/tickets/${id}`, undefined, s.ticketDetailSchema)).data;
const opsView = async (who, id) => (await who.api("GET", `${desk}/tickets/${id}`, undefined, s.opsTicketDetailSchema)).data;
const change = (who, id, changes) => who.api("PATCH", `${desk}/tickets/${id}`, changes);
async function sendFile(who, side, id, bytes, { name = "shot.png", type = "image/png", messageId } = {}) {
  const form = new FormData();
  if (bytes) form.set("file", new File([bytes], name, { type }));
  if (messageId) form.set("messageId", messageId);
  const response = await fetch(`${process.env.API_URL}${side}/tickets/${id}/attachments`, { method: "POST", headers: who ? { Authorization: `Bearer ${who.token}` } : {}, body: form });
  const json = await response.json();
  return { status: response.status, id: json.data?.id, json };
}
/** Waits for an email to an address about something. */
async function mail(to, subject) {
  for (let i = 0; i < 60; i++) {
    const { messages } = await (await fetch(`${process.env.MAILBOX_URL}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)).json();
    const found = messages.find((m) => m.Subject.includes(subject));
    if (found) return (await fetch(`${process.env.MAILBOX_URL}/api/v1/message/${found.ID}`)).json();
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(`No email "${subject}" for ${to}`);
}

describe("support tickets", () => {
  test("nobody gets in on the wrong side", async () => {
    const asha = await participant();
    const id = randomUUID();
    const portal = [["GET", "/categories"], ["GET", "/tickets"], ["POST", "/tickets", {}], ["GET", `/tickets/${id}`], ["POST", `/tickets/${id}/messages`, {}], ["POST", `/tickets/${id}/attachments`, {}], ["GET", `/attachments/${id}`]];
    const staff = [["GET", "/tickets"], ["GET", `/tickets/${id}`], ["PATCH", `/tickets/${id}`, {}], ["POST", `/tickets/${id}/messages`, {}], ["POST", `/tickets/${id}/attachments`, {}], ["GET", `/attachments/${id}`]];
    const admins = [["GET", "/categories"], ["POST", "/categories", {}], ["PATCH", `/categories/${id}`, {}], ["GET", "/agents"], ["PATCH", `/agents/${id}`, {}], ["GET", "/settings"], ["PATCH", "/settings", {}], ["GET", "/metrics"], ["GET", "/emails"], ["POST", `/emails/${id}/retry`, {}]];
    const expect = async (who, base, list, status) => { for (const [method, path, body] of list) assert.equal((await who(method, base + path, body)).status, status, `${method} ${base}${path}`); };
    await Promise.all([
      expect(api(), mine, portal, 401), expect(admin.api, mine, portal, 403), expect(agent.api, mine, portal, 403),
      expect(api(), desk, [...staff, ...admins], 401), expect(asha.api, desk, [...staff, ...admins], 403), expect(agent.api, desk, admins, 403),
    ]);
    const temporary = await participant({ temporary: true });
    assert.equal((await temporary.api("GET", `${mine}/tickets`)).code, "PASSWORD_CHANGE_REQUIRED");
  });

  test("the form is checked against the category's own questions, on the server and in the database", async () => {
    const asha = await participant();
    const home = (await asha.api("GET", `${mine}/categories`, undefined, s.supportHomeSchema)).data;
    assert.ok(home.categories.length >= 6 && home.categories.every((c) => c.isActive));
    const field = (label) => payments.fields.find((f) => f.label === label).id;
    const good = answersFor(payments);
    const wrong = [
      [{ subject: "Hi" }, "subject"], [{ description: "Too short" }, "description"], [{ description: "x".repeat(5001) }, "description"], [{ contactEmail: "nobody" }, "contactEmail"],
      [{ answers: {} }, `answers.${field("Transaction ID")}`], [{ answers: { ...good, [field("Payment date")]: "2026-02-31" } }, `answers.${field("Payment date")}`],
      [{ answers: { ...good, [field("Amount in rupees")]: "lots" } }, `answers.${field("Amount in rupees")}`], [{ answers: { ...good, [field("Amount in rupees")]: "0" } }, `answers.${field("Amount in rupees")}`],
    ];
    for (const [over, path] of wrong) {
      const { status, json } = await asha.api("POST", `${mine}/tickets`, input(asha, payments, over));
      assert.equal(status, 422);
      assert.equal(json.error.fields[0].path, path);
      const { requestId, categoryId, ...rest } = input(asha, payments, over);
      assert.equal((await asha.db.rpc("create_support_ticket", { p_request_id: requestId, p_category_id: categoryId, p_input: rest })).error?.hint, "VALIDATION_ERROR", path);
    }
    assert.equal((await asha.api("POST", `${mine}/tickets`, input(asha, technical, { answers: { ...answersFor(technical), [technical.fields[0].id]: "A toaster" } }))).status, 422);
    assert.equal((await asha.api("POST", `${mine}/tickets`, input(asha, { ...payments, id: randomUUID() }))).status, 422);
    assert.deepEqual((await asha.api("GET", `${mine}/tickets`)).data, []);
  });

  test("sending the same form many times makes one ticket and one email", async () => {
    const asha = await participant();
    const same = input(asha);
    const sent = await Promise.all(Array.from({ length: 6 }, () => asha.api("POST", `${mine}/tickets`, same)));
    assert.ok(sent.every((r) => r.status === 201));
    assert.equal(new Set(sent.map((r) => r.data.id)).size, 1);
    const [ticket, ...rest] = (await asha.api("GET", `${mine}/tickets`, undefined, s.ticketSchema.array())).data;
    assert.equal(rest.length, 0);
    assert.match(ticket.ticketNumber, /^SUP-\d{4}-\d{6}$/);
    assert.equal(ticket.status, "OPEN");
    const got = await mail(asha.email, `[${ticket.ticketNumber}]`);
    assert.ok(got.Text.includes(`https://events.example.com/portal/support/tickets/${ticket.id}`));
    assert.ok(!got.Text.includes("The money left"), "what was written stays out of the confirmation");
    assert.equal((await service.from("support_notification_logs").select("id").eq("ticket_id", ticket.id)).data.length, 1);
    const [note] = (await asha.api("GET", "/api/portal/notifications", undefined, p.notificationsSchema)).data.notifications;
    assert.deepEqual([note.type, note.relatedUrl], ["SUPPORT", `/portal/support/tickets/${ticket.id}`]);
    const detail = await view(asha, ticket.id);
    assert.deepEqual(detail.answers.map((a) => a.value), ["Text", "2026-12-20", "250.50"]);
    // Two people at once never share a number.
    const crowd = await Promise.all(Array.from({ length: 4 }, () => participant()));
    assert.equal(new Set((await Promise.all(crowd.map((who) => open(who)))).map((t) => t.ticketNumber)).size, 4);
  });

  test("a conversation from open to closed, with the statuses, emails and history it should have", async () => {
    const asha = await participant();
    const { id, ticketNumber } = await open(asha);
    const requestId = randomUUID();
    for (let i = 0; i < 2; i++) assert.equal((await answer(agent, id, { requestId })).status, 201);
    let seen = (await asha.api("GET", `${mine}/tickets`)).data[0];
    assert.deepEqual([seen.status, seen.hasNewReply], ["IN_PROGRESS", true], "a first answer starts the work");
    const first = await view(asha, id);
    assert.deepEqual(first.messages.map((m) => m.message), ["We are looking at it."], "the same reply sent twice is one reply");
    assert.equal((await asha.api("GET", `${mine}/tickets`)).data[0].hasNewReply, false);
    assert.ok((await mail(asha.email, "New reply from support")).Text.includes("We are looking at it."));

    assert.equal((await answer(agent, id, { message: "Which bank?", status: "WAITING_FOR_USER" })).status, 201);
    assert.equal((await view(asha, id)).ticket.status, "WAITING_FOR_USER");
    await mail(asha.email, "We need more information");
    assert.equal((await reply(asha, id, "State Bank")).status, 201);
    assert.equal((await view(asha, id)).ticket.status, "OPEN");
    assert.ok((await mail(agent.email, `[${ticketNumber}]`)).Text.includes(`/ops/support/${id}`), "whoever handles the category hears of it");

    assert.equal((await answer(agent, id, { message: "Refunded.", status: "RESOLVED" })).status, 201);
    await mail(asha.email, "Your ticket is resolved");
    assert.equal((await change(agent, id, { status: "CLOSED" })).status, 200);
    assert.equal((await answer(agent, id)).status, 422, "a closed ticket has to be opened first");
    const closed = await view(asha, id);
    assert.deepEqual([closed.ticket.status, closed.ticket.canReply], ["CLOSED", true]);
    assert.equal((await reply(asha, id, "It isn't there yet.")).status, 201);
    assert.equal((await view(asha, id)).ticket.status, "OPEN");

    const { activity } = await opsView(admin, id);
    assert.deepEqual(activity.filter((a) => a.activityType === "STATUS_CHANGED").map((a) => [a.oldValue, a.newValue, a.actorName]), [
      ["OPEN", "IN_PROGRESS", agent.name], ["IN_PROGRESS", "WAITING_FOR_USER", agent.name], ["WAITING_FOR_USER", "OPEN", asha.name], ["OPEN", "RESOLVED", agent.name], ["RESOLVED", "CLOSED", agent.name], ["CLOSED", "OPEN", asha.name],
    ]);
    // Long after closing it stays closed.
    await change(agent, id, { status: "CLOSED" });
    assert.ifError((await service.from("support_tickets").update({ closed_at: "2026-01-01T00:00:00Z" }).eq("id", id)).error);
    assert.equal((await view(asha, id)).ticket.canReply, false);
    assert.equal((await reply(asha, id)).status, 422);
  });

  test("a resolved ticket closes by itself after the days that were set", async () => {
    const asha = await participant();
    const { id } = await open(asha);
    await change(admin, id, { status: "RESOLVED" });
    assert.ifError((await service.from("support_tickets").update({ resolved_at: "2026-01-01T00:00:00Z" }).eq("id", id)).error);
    assert.equal((await asha.api("GET", `${mine}/tickets`)).data[0].status, "CLOSED");
    const { activity } = await opsView(admin, id);
    assert.deepEqual([activity.at(-1).newValue, activity.at(-1).actorName], ["CLOSED", null]);
  });

  test("tickets are private: another participant finds nothing, by any road", async () => {
    const [asha, bala] = await Promise.all([participant(), participant()]);
    const { id } = await open(asha);
    const file = await sendFile(asha, mine, id, files.png);
    assert.equal(file.status, 201, JSON.stringify(file.json));
    for (const [method, path, body] of [["GET", `/tickets/${id}`], ["POST", `/tickets/${id}/messages`, { requestId: randomUUID(), message: "Hello" }], ["GET", `/attachments/${file.id}`]]) assert.equal((await bala.api(method, mine + path, body)).status, 404);
    assert.equal((await sendFile(bala, mine, id, files.png)).status, 404);
    assert.equal((await sendFile(null, mine, id, files.png)).status, 401);
    const tables = ["support_tickets", "support_messages", "support_attachments", "support_ticket_activity", "support_ticket_field_values", "support_ticket_details", "support_message_details", "support_activity_details"];
    for (const table of tables) {
      const column = ["support_tickets", "support_ticket_details"].includes(table) ? "id" : "ticket_id";
      assert.deepEqual((await bala.db.from(table).select("*").eq(column, id)).data, [], table);
      assert.deepEqual((await other.db.from(table).select("*").eq(column, id)).data, [], `${table} for staff who don't handle it`);
      assert.equal((await direct().from(table).select("*")).error?.code, "42501");
    }
    assert.equal((await bala.db.rpc("reply_to_my_support_ticket", { p_ticket_id: id, p_request_id: randomUUID(), p_message: "Hello" })).error.hint, "NOT_FOUND");
    // Nobody writes to a table, not even their own rows.
    for (const who of [asha, agent, admin]) {
      assert.equal((await who.db.from("support_tickets").update({ priority: "URGENT" }).eq("id", id)).error?.code, "42501");
      assert.equal((await who.db.from("support_messages").insert({ ticket_id: id, sender_role: "SUPPORT", message: "x", request_id: randomUUID() })).error?.code, "42501");
      assert.equal((await who.db.rpc("claim_support_emails", { p_limit: 1 })).error?.code, "42501");
      if (who !== admin) assert.deepEqual((await who.db.from("support_notification_logs").select("*")).data, []);
    }
    for (const call of [["answer_support_ticket", { p_ticket_id: id, p_request_id: randomUUID(), p_message: "x" }], ["update_support_ticket", { p_ticket_id: id, p_changes: { priority: "URGENT" } }], ["support_metrics", {}], ["save_support_settings", { p: {} }]]) assert.equal((await asha.db.rpc(...call)).error?.hint, "FORBIDDEN", call[0]);
  });

  test("an internal note and its files never reach the participant", async () => {
    const asha = await participant();
    const { id } = await open(asha);
    const before = await view(asha, id);
    const { data: note } = await answer(agent, id, { message: "Secret: looks like fraud", internal: true });
    const file = await sendFile(agent, desk, id, files.png, { messageId: note.id });
    assert.equal(file.status, 201);
    assert.deepEqual(await view(asha, id), before, "not even a date changes");
    assert.equal((await asha.api("GET", `${mine}/attachments/${file.id}`)).status, 404);
    for (const table of ["support_messages", "support_message_details", "support_attachments"]) assert.deepEqual((await asha.db.from(table).select("*").eq("ticket_id", id)).data, []);
    assert.deepEqual((await asha.db.from("support_activity_details").select("activity_type").eq("ticket_id", id)).data, [{ activity_type: "CREATED" }]);
    const { data: { storage_path: path } } = await service.from("support_attachments").select("storage_path").eq("id", file.id).single();
    assert.ok((await asha.db.storage.from("support-attachments").createSignedUrl(path, 60)).error);
    const seen = await opsView(agent, id);
    assert.deepEqual([seen.messages[0].isInternalNote, seen.messages[0].senderName, seen.attachments.length, seen.ticket.status], [true, agent.name, 1, "OPEN"]);
    assert.equal((await answer(agent, id, { internal: true, status: "RESOLVED" })).status, 422);
    const { data: log } = await service.from("support_notification_logs").select("event_type").eq("ticket_id", id);
    assert.deepEqual(log.map((l) => l.event_type), ["TICKET_CREATED"]);
  });

  test("staff handle their categories and what is assigned to them, and nothing else", async () => {
    const asha = await participant();
    const [paid, broken] = [await open(asha), await open(asha, technical)];
    const queue = async (who) => (await who.api("GET", `${desk}/tickets`, undefined, s.opsTicketsSchema)).data;
    const has = async (who, id) => (await queue(who)).tickets.some((t) => t.id === id);
    assert.deepEqual([await has(agent, paid.id), await has(agent, broken.id), await has(admin, broken.id)], [true, false, true]);
    assert.equal((await queue(other)).handles, false);
    for (const [method, path, body] of [["GET", ""], ["PATCH", "", { priority: "HIGH" }], ["POST", "/messages", { requestId: randomUUID(), message: "Hello" }]]) assert.equal((await agent.api(method, `${desk}/tickets/${broken.id}${path}`, body)).status, 404);
    assert.equal((await sendFile(agent, desk, broken.id, files.png)).status, 404);

    assert.equal((await change(agent, paid.id, { assigneeId: other.id })).status, 403);
    assert.equal((await change(agent, paid.id, { assigneeId: agent.id })).status, 200);
    assert.equal((await change(admin, paid.id, { assigneeId: asha.id })).status, 422);
    assert.equal((await change(admin, broken.id, { assigneeId: other.id })).status, 200);
    assert.deepEqual([await has(other, broken.id), await has(other, paid.id)], [true, false]);
    assert.equal((await change(other, broken.id, { priority: "URGENT", status: "IN_PROGRESS" })).status, 200);
    assert.equal((await change(other, broken.id, { priority: "SKY_HIGH" })).status, 422);
    const { ticket, activity } = await opsView(other, broken.id);
    assert.deepEqual([ticket.priority, ticket.assignedAgentName, ticket.status], ["URGENT", other.name, "IN_PROGRESS"]);
    assert.deepEqual(activity.slice(1, 3).map((a) => [a.activityType, a.oldValue, a.newValue]), [["ASSIGNED", null, other.name], ["PRIORITY_CHANGED", "NORMAL", "URGENT"]]);
    await reply(asha, broken.id);
    await mail(other.email, `[${broken.ticketNumber}]`);
    assert.equal((await change(other, broken.id, { assigneeId: null })).status, 200, "giving it back is allowed, and ends the access");
    assert.equal((await other.api("GET", `${desk}/tickets/${broken.id}`)).status, 404);
  });

  test("files are checked by their contents, limited, and opened only through short-lived links", async () => {
    const asha = await participant();
    const { id } = await open(asha);
    for (const [bytes, over] of [[Buffer.from("<html><script>alert(1)</script></html>"), {}], [Buffer.from("MZ not a picture"), { name: "a.pdf", type: "application/pdf" }], [Buffer.alloc(0), {}], [null, {}], [Buffer.concat([files.png, Buffer.alloc(4 * 1024 * 1024), files.png]), {}]]) assert.equal((await sendFile(asha, mine, id, bytes, over)).status, 422);
    assert.equal((await service.storage.from("support-attachments").list(id)).data.length, 0, "nothing that was refused is left behind");
    const webp = Buffer.from("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==", "base64");
    assert.equal((await sendFile(asha, mine, id, files.pdf, { name: "../../bill.pdf", type: "image/png" })).status, 201);
    assert.equal((await sendFile(asha, mine, id, webp, { name: "a.webp", type: "image/webp" })).status, 201);
    for (let i = 0; i < 3; i++) assert.equal((await sendFile(asha, mine, id, files.png)).status, 201);
    assert.equal((await sendFile(asha, mine, id, files.png)).status, 409);
    const detail = await view(asha, id);
    assert.deepEqual(detail.attachments.slice(0, 2).map((a) => a.mimeType), ["application/pdf", "image/webp"]);
    assert.ok(!JSON.stringify(detail).includes("storage"));
    const { url } = (await asha.api("GET", `${mine}/attachments/${detail.attachments[0].id}`)).data;
    assert.deepEqual(Buffer.from(await (await fetch(url)).arrayBuffer()), files.pdf);
    assert.ok((await agent.api("GET", `${desk}/attachments/${detail.attachments[0].id}`)).data.url);
    assert.equal((await other.api("GET", `${desk}/attachments/${detail.attachments[0].id}`)).status, 404);
    const { data: { storage_path: path } } = await service.from("support_attachments").select("storage_path").eq("id", detail.attachments[0].id).single();
    assert.ok((await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/support-attachments/${path}`)).status >= 400);
    assert.ok((await asha.db.storage.from("support-attachments").upload(`${id}/x.png`, files.png)).error);
    // Not onto a message of someone else.
    const { data: message } = await answer(agent, id);
    assert.equal((await sendFile(asha, mine, id, files.png, { messageId: message.id })).status, 404);
  });

  test("too many tickets in an hour are refused", async () => {
    const asha = await participant();
    for (let i = 0; i < 5; i++) await open(asha);
    assert.equal((await asha.api("POST", `${mine}/tickets`, input(asha))).code, "LIMIT_REACHED");
  });

  test("an email that fails leaves the ticket alone, and can be sent again", async () => {
    const asha = await participant();
    const { id } = await open(asha);
    await mail(asha.email, "We received your ticket");
    const { data: row, error } = await service.from("support_notification_logs").insert({ ticket_id: id, event_type: "STATUS_CHANGED", recipient: "not an address", subject: "Second try", body: "Text", link: `/portal/support/tickets/${id}` }).select("id").single();
    assert.ifError(error);
    const entry = async () => (await admin.api("GET", `${desk}/emails`, undefined, s.supportEmailsSchema)).data.unsent.find((e) => e.id === row.id);
    await admin.api("GET", `${desk}/tickets`);
    for (let i = 0; i < 50 && (await entry()).deliveryStatus !== "FAILED"; i++) await new Promise((done) => setTimeout(done, 100));
    const failed = await entry();
    assert.deepEqual([failed.deliveryStatus, failed.attempts], ["FAILED", 1]);
    assert.ok(failed.errorMessage);
    assert.equal((await view(asha, id)).ticket.status, "OPEN");
    await service.from("support_notification_logs").update({ recipient: asha.email }).eq("id", row.id);
    assert.equal((await admin.api("POST", `${desk}/emails/${row.id}/retry`, {})).status, 200);
    await mail(asha.email, "Second try");
    for (let i = 0; i < 50 && (await entry()); i++) await new Promise((done) => setTimeout(done, 100));
    assert.equal(await entry(), undefined);
  });

  test("admins change categories, and old tickets keep what they were asked", async () => {
    const asha = await participant();
    const field = { label: "Room", type: "TEXT", required: true, help: "", options: [], min: 2, max: 10 };
    const body = { name: `Venue ${randomUUID().slice(0, 6)}`, description: "Rooms", isActive: true, displayOrder: 9, fields: [field, { ...field, label: "Floor", type: "SELECT", min: null, max: null, options: ["1", "2"] }] };
    const { data: { id } } = await admin.api("POST", `${desk}/categories`, body);
    assert.equal((await admin.api("POST", `${desk}/categories`, { ...body, name: body.name.toUpperCase() })).status, 409);
    assert.equal((await admin.api("POST", `${desk}/categories`, { ...body, name: "Empty list", fields: [{ ...field, type: "SELECT" }] })).status, 422);
    const load = async () => (await admin.api("GET", `${desk}/categories`, undefined, s.supportCategorySchema.array())).data.find((c) => c.id === id);
    const made = await load();
    const [room, floor] = made.fields;
    assert.equal((await asha.api("POST", `${mine}/tickets`, input(asha, made, { answers: { [room.id]: "A", [floor.id]: "1" } }))).status, 422);
    const ticket = await open(asha, made, { answers: { [room.id]: "A-101", [floor.id]: "2" } });

    assert.equal((await admin.api("PATCH", `${desk}/categories/${id}`, { ...body, isActive: false, fields: [{ ...floor, label: "Which floor?" }] })).status, 200);
    const changed = await load();
    assert.deepEqual(changed.fields.map((f) => [f.id, f.label]), [[floor.id, "Which floor?"]]);
    const detail = await view(asha, ticket.id);
    assert.equal(detail.ticket.categoryName, body.name);
    assert.deepEqual(detail.answers, [{ label: "Room", value: "A-101" }, { label: "Floor", value: "2" }]);
    assert.ok(!(await asha.api("GET", `${mine}/categories`)).data.categories.some((c) => c.id === id));
    assert.equal((await asha.api("POST", `${mine}/tickets`, input(asha, changed, { answers: { [floor.id]: "2" } }))).status, 422);
    const logs = (await admin.api("GET", "/api/audit-logs?pageSize=200")).data;
    assert.ok(logs.some((l) => l.text === `Support category saved: ${body.name}`));
  });

  test("rules, agents and figures are for admins", async () => {
    const { data: was } = await admin.api("GET", `${desk}/settings`, undefined, s.supportSettingsSchema);
    assert.deepEqual(was, { maxFileMb: 4, maxFiles: 5, autoCloseDays: 7, reopenDays: 14, replyStatus: "OPEN" });
    for (const over of [{ maxFileMb: 5 }, { maxFiles: -1 }, { autoCloseDays: 0 }, { replyStatus: "CLOSED" }]) assert.equal((await admin.api("PATCH", `${desk}/settings`, { ...was, ...over })).status, 422);
    assert.equal((await admin.api("PATCH", `${desk}/settings`, was, s.supportSettingsSchema)).status, 200);
    const agents = (await admin.api("GET", `${desk}/agents`, undefined, s.supportAgentSchema.array())).data;
    assert.deepEqual(agents.find((a) => a.id === agent.id).categoryIds, [payments.id]);
    const asha = await participant();
    assert.equal((await admin.api("PATCH", `${desk}/agents/${asha.id}`, { categoryIds: [payments.id] })).status, 404);
    const { data: metrics } = await admin.api("GET", `${desk}/metrics`, undefined, s.supportMetricsSchema);
    assert.equal(metrics.total, metrics.open + metrics.inProgress + metrics.waiting + metrics.resolved + metrics.closed);
  });
});
