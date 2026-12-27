/** The assistant's lookups, limits and failures. The AI service is played by a server in this file, so no key is used and nothing is paid for. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, beforeEach, describe, test } from "node:test";
import * as a from "../../src/types/assistant.ts";
import { api, assign, direct, eventInput, goodieInput, make, participantInput, person, service } from "./helpers.mjs";

const path = "/api/ops/assistant";
let server, script, seen;
/** Asks for the given lookups, then repeats what came back, so a test can read the figures the model would get. */
const lookUp = (...calls) => ({ input }) => {
  const results = input.filter((step) => step.type === "function_result");
  if (results.length) return said(JSON.stringify(results.map((r) => ({ error: r.is_error, text: r.result }))));
  return { status: "requires_action", steps: [{ type: "thought", signature: "c2lnbmVk" }, ...calls.map(([name, args], i) => ({ type: "function_call", id: `call_${i}`, name, arguments: args }))] };
};
const said = (text, status = "completed") => ({ status, steps: text ? [{ type: "model_output", content: [{ type: "text", text }] }] : [] });
const say = (...args) => () => said(...args);

let admin, staff, one, two;
before(async () => {
  server = createServer((request, response) => {
    let raw = "";
    request.on("data", (part) => (raw += part)).on("end", () => {
      const body = JSON.parse(raw);
      seen.push({ body, headers: request.headers });
      const { error, message = "secret detail", ...reply } = script(body);
      response.writeHead(error ?? 200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(error ? { error: { code: error, message } } : { id: "int_test", object: "interaction", model: body.model, ...reply }));
    });
  });
  await new Promise((done) => server.listen(54926, "127.0.0.1", done));
  [admin, staff] = await Promise.all([person("ADMIN"), person("STAFF")]);
  one = await make(admin, "/api/events", eventInput({ name: "Assistant one", capacity: 50 }));
  two = await make(admin, "/api/events", eventInput({ name: "Assistant two" }));
  const add = (event, over) => make(admin, `/api/events/${event.id}/participants`, participantInput(over));
  const asha = { name: "Asha Private", email: "asha.private@example.com", phone: "9876501234", department: "CSE", college: "VIT Chennai", year: "2" };
  const first = await add(one, asha);
  await add(one, { department: " cse", college: "VIT Chennai", year: "3" });
  await add(one, { department: "ECE", college: "Other College", year: "2" });
  await add(two, asha);
  await admin.api("POST", `/api/events/${one.id}/attendance/check-in`, { registrationId: first.id });
  const shirt = await make(admin, `/api/events/${one.id}/goodies`, goodieInput({ name: "T-shirt", initialStock: 10 }));
  const issued = await admin.api("POST", `/api/events/${one.id}/goodies/issue`, { registrationId: first.id, goodieId: shirt.id, quantity: 1 });
  assert.ok(issued.status < 300, JSON.stringify(issued.json));
  await assign(admin, staff, one);
});
after(() => server.close());
beforeEach(async () => {
  seen = [];
  script = say("Hello.");
  await service.from("assistant_questions").delete().gte("id", 0);
});

const ask = (who, text = "How many?", over = {}) => who.api("POST", path, { messages: [{ role: "user", text }], ...over }, a.assistantAnswerSchema);
/** What the lookups gave, as this person. */
const figures = async (who, ...calls) => {
  script = lookUp(...calls);
  const { status, data, json } = await ask(who);
  assert.equal(status, 200, JSON.stringify(json));
  return JSON.parse(data.text).map((r) => (r.error ? r : JSON.parse(r.text)));
};

describe("assistant", { concurrency: false }, () => {
  test("for organisers only", async () => {
    const participant = await person("PARTICIPANT");
    for (const method of ["GET", "POST"]) {
      assert.equal((await api()(method, path, method === "POST" ? { messages: [{ role: "user", text: "Hi" }] } : undefined)).status, 401);
      assert.equal((await participant.api(method, path, method === "POST" ? { messages: [{ role: "user", text: "Hi" }] } : undefined)).status, 403);
    }
    assert.equal((await participant.db.rpc("count_assistant_question")).error?.hint, "FORBIDDEN");
    assert.equal((await direct().rpc("count_assistant_question")).error?.code, "42501");
    assert.deepEqual((await staff.api("GET", path, undefined, a.assistantSetupSchema)).data, { ready: true });
    assert.equal(seen.length, 0);
  });

  test("counts registrations with filters and groups", async () => {
    const ids = [one.id];
    const [all, both, dept, second, came] = await figures(admin,
      ["count_registrations", { eventIds: ids }],
      ["count_registrations", { eventIds: [one.id, two.id], groupBy: "event" }],
      ["count_registrations", { eventIds: ids, groupBy: "department" }],
      ["count_registrations", { eventIds: ids, year: "2", college: "vit" }],
      ["count_registrations", { eventIds: ids, attendance: "PRESENT" }]);
    assert.deepEqual([all.registrations, all.differentPeople], [3, 3]);
    assert.deepEqual([both.registrations, both.differentPeople], [4, 3], "one person at two events is one person");
    assert.deepEqual(both.groups, [{ name: "Assistant one", count: 3 }, { name: "Assistant two", count: 1 }]);
    assert.deepEqual(dept.groups.map((g) => [g.name.toUpperCase(), g.count]), [["CSE", 2], ["ECE", 1]]);
    assert.deepEqual([second.registrations, came.registrations], [1, 1]);
  });

  test("the other figures match the records", async () => {
    const [events, attendance, goodies, money, accounts, support] = await figures(admin,
      ["list_events", {}], ["attendance_figures", { eventId: one.id }], ["goodies_figures", { eventId: one.id }], ["payment_figures", { eventIds: [one.id] }], ["account_figures", { eventIds: [one.id] }], ["support_figures", {}]);
    const row = events.events.find((e) => e.id === one.id);
    assert.deepEqual([row.confirmedRegistrations, row.attended, row.notAttended, row.placesLeft], [3, 1, 2, 47]);
    assert.deepEqual([attendance.peopleWhoCame, attendance.checkInsAltogether, attendance.cameToEverySessionWithCheckIns], [1, 1, 1]);
    assert.deepEqual([goodies.items[0].stock, goodies.items[0].handedOut, goodies.items[0].left, goodies.items[0].peopleWhoReceivedIt], [10, 1, 9, 1]);
    assert.equal(money.totals.nothingToPay, 3);
    assert.deepEqual([accounts.people, accounts.noAccount], [3, 3]);
    assert.equal(typeof support.notResolvedYet, "number");
  });

  test("an organiser gets only their own events, and no admin figures", async () => {
    const [events, all, other] = await figures(staff, ["list_events", {}], ["count_registrations", {}], ["count_registrations", { eventIds: [two.id] }]);
    assert.deepEqual(events.events.map((e) => e.id), [one.id]);
    assert.equal(all.registrations, 3);
    assert.ok(other.error, "refused, instead of a wrong 0");
    const tools = seen[0].body.tools.map((t) => t.name);
    assert.ok(tools.includes("count_registrations"));
    assert.ok(!tools.includes("payment_figures") && !tools.includes("account_figures"));
    assert.ok(!JSON.stringify(seen).includes("Assistant two"));
    await ask(staff, "Hi", { eventId: two.id });
    assert.ok(!JSON.stringify(seen.at(-1).body).includes("Assistant two"), "nor by naming its ID");
  });

  test("no participant's name, email or phone number is sent to the AI service", async () => {
    await figures(admin, ["list_events", {}], ["count_registrations", { groupBy: "college" }], ["attendance_figures", { eventId: one.id }], ["goodies_figures", { eventId: one.id }], ["payment_figures", {}], ["account_figures", {}], ["support_figures", {}]);
    const sent = JSON.stringify(seen.map(({ body }) => body));
    for (const secret of ["Asha Private", "asha.private", "9876501234", admin.email, process.env.SUPABASE_SERVICE_ROLE_KEY]) assert.ok(!sent.includes(secret), secret);
    assert.ok(seen.every(({ body }) => body.store === false), "nothing is kept there");
  });

  test("the conversation and the selected event go along, and the answer comes back plain", async () => {
    script = say("**3** people are registered.");
    const { data } = await admin.api("POST", path, { messages: [{ role: "user", text: "How many events?" }, { role: "assistant", text: "Two." }, { role: "user", text: "And people?" }], eventId: one.id }, a.assistantAnswerSchema);
    assert.deepEqual(data, { text: "3 people are registered.", sources: [] });
    assert.equal(seen[0].body.input.length, 3);
    assert.ok(JSON.stringify(seen[0].body.system_instruction).includes(one.id));
    script = lookUp(["list_events", {}]);
    assert.deepEqual((await ask(admin)).data.sources, ["Events"]);
  });

  test("bad input is refused before anything is paid for", async () => {
    for (const messages of [[], [{ role: "user", text: " " }], [{ role: "user", text: "x".repeat(1001) }], [{ role: "assistant", text: "Hi" }], [{ role: "system", text: "Hi" }], Array(13).fill({ role: "user", text: "Hi" })])
      assert.equal((await admin.api("POST", path, { messages })).status, 422);
    assert.equal(seen.length, 0);
  });

  test("failures are said plainly, without the service's own words", async () => {
    for (const [error, message, words] of [[400, "API key not valid. Please pass a valid API key.", /key/], [403, undefined, /key/], [429, undefined, /free questions/], [400, undefined, /right now/], [500, undefined, /right now/]]) {
      script = () => ({ error, message });
      const { status: got, json } = await ask(admin);
      assert.equal(got, 503);
      assert.match(json.error.message, words);
      assert.ok(!JSON.stringify(json).includes("secret detail"));
    }
    script = say("Half a fig", "incomplete");
    assert.equal((await ask(admin)).status, 503);
    script = say("", "failed");
    assert.equal((await ask(admin)).status, 503);
  });

  test("a second model answers from the start when the first has run out", async () => {
    const look = lookUp(["list_events", {}]);
    script = (body) => (body.model === seen[0].body.model && body.input.length > 1 ? { error: 429 } : look(body));
    const { status, data } = await ask(admin);
    assert.equal(status, 200);
    assert.deepEqual(data.sources, ["Events"]);
    assert.equal(seen.length, 4);
    assert.notEqual(seen[2].body.model, seen[0].body.model);
    assert.equal(seen[2].body.input.length, 1, "without the first model's own steps");
  });

  test("a lookup asked for wrongly is explained to the model, and its own steps go back unchanged", async () => {
    const [bad, none] = await figures(admin, ["count_registrations", { groupBy: "phone" }], ["delete_event", { id: one.id }]);
    assert.ok(bad.error && none.error);
    assert.deepEqual(seen[1].body.input[1], { type: "thought", signature: "c2lnbmVk" });
    assert.ok(!/additionalProperties|\$schema|pattern/.test(JSON.stringify(seen[0].body.tools)));
  });

  test("a loop that never ends is stopped", async () => {
    script = () => ({ status: "requires_action", steps: [{ type: "function_call", id: `call_${seen.length}`, name: "list_events", arguments: {} }] });
    assert.equal((await ask(admin)).status, 503);
    assert.equal(seen.length, 6);
  });

  test("fifteen questions in five minutes, even when asked at once", async () => {
    const answers = await Promise.all(Array.from({ length: 20 }, () => ask(staff)));
    assert.equal(answers.filter((x) => x.status === 200).length, 15);
    assert.equal(answers.filter((x) => x.status === 409).length, 5);
    assert.equal(seen.length, 15);
    assert.equal((await ask(admin)).status, 200, "one person's limit isn't another's");
    const { data } = await service.from("assistant_questions").select("*").limit(1);
    assert.deepEqual(Object.keys(data[0]).sort(), ["asked_at", "id", "user_id"], "no question is kept");
  });
});
