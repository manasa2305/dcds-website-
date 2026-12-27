import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const { API_URL, NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey, SUPABASE_SERVICE_ROLE_KEY: serviceKey } = process.env;
if (!API_URL || !url || !anonKey || !serviceKey) throw new Error("Run these with: npm run test:backend");
// The tests write records and accounts, so they never run against a project on the internet.
for (const address of [API_URL, url]) if (!["127.0.0.1", "localhost"].includes(new URL(address).hostname)) throw new Error(`Refusing to test against ${address}.`);

const quiet = { auth: { persistSession: false, autoRefreshToken: false } };
export const service = createClient(url, serviceKey, quiet);
/** Supabase as someone with only the public key would reach it, skipping the API. */
export const direct = (token) => createClient(url, anonKey, { ...quiet, global: token ? { headers: { Authorization: `Bearer ${token}` } } : {} });

/** Makes an account and signs in for real. */
export async function person(role, name = `Test ${role} ${randomBytes(3).toString("hex")}`) {
  const email = `${randomUUID()}@example.com`;
  const password = randomUUID();
  const made = await service.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
  assert.ifError(made.error);
  if (role !== "PARTICIPANT") assert.ifError((await service.from("profiles").update({ role }).eq("id", made.data.user.id)).error);
  const signedIn = await createClient(url, anonKey, quiet).auth.signInWithPassword({ email, password });
  assert.ifError(signedIn.error);
  const token = signedIn.data.session.access_token;
  return { id: made.data.user.id, name, email, password, token, session: signedIn.data.session, api: api(token), db: direct(token) };
}

/** Waits for the email Supabase sends to an address, and gives the link in it. */
export async function linkFor(email) {
  const { MAILBOX_URL } = process.env;
  for (let i = 0; i < 50; i++) {
    const { messages } = await (await fetch(`${MAILBOX_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    if (messages.length) {
      const { HTML } = await (await fetch(`${MAILBOX_URL}/api/v1/message/${messages[0].ID}`)).json();
      return HTML.match(/href="([^"]+\/verify\?[^"]+)"/)[1].replaceAll("&amp;", "&");
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(`No email came for ${email}`);
}

/** What the pass of a registration holds now, or did some 20 second windows ago. Only the database can work it out, so this asks it as its owner. */
export const passOf = (registrationId, ago = 0) => execFileSync("docker", ["exec", "-e", `PGPASSWORD=${process.env.DB_PASSWORD}`, process.env.DB_CONTAINER, "psql", "-h", "127.0.0.1", "-U", "supabase_admin", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAtc",
  `select private.pass_code('${registrationId}', floor(extract(epoch from clock_timestamp()) / 20)::bigint - ${ago})`], { encoding: "utf8" }).trim();

let desk;
/** Someone organisers imported, with an account from them. `temporary` leaves them with the password they were sent. */
export async function participant({ name = `Portal ${randomBytes(3).toString("hex")}`, temporary = false, ...over } = {}) {
  desk ??= person("ADMIN").then(async (admin) => ({ admin, event: await make(admin, "/api/events", eventInput()) }));
  const [{ admin, event }, who] = await Promise.all([desk, person("PARTICIPANT", name)]);
  const { id } = await make(admin, `/api/events/${event.id}/participants`, participantInput({ name, email: who.email, college: "Test College", ...over }));
  const { data } = await service.from("event_registrations").select("participant_id").eq("id", id).single();
  // Only the person is wanted: each test registers them for what it needs.
  assert.ifError((await service.from("event_registrations").delete().eq("id", id)).error);
  assert.ifError((await service.rpc("provision_participant", { p_participant_id: data.participant_id, p_user_id: who.id, p_temporary: temporary })).error);
  return who;
}

/** The smallest files of each kind that hold together. */
export const files = {
  png: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
  pdf: Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n"),
};
export async function upload(token, path, bytes, { name = "receipt.png", type = "image/png", reference } = {}) {
  const form = new FormData();
  if (bytes) form.set("receipt", new File([bytes], name, { type }));
  if (reference) form.set("reference", reference);
  const response = await fetch(API_URL + path, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form });
  const json = await response.json();
  return { status: response.status, json, data: json.data, code: json.error?.code };
}

/** Calls the API. `schema`, when given, is Person 1's own definition of the answer. */
export function api(token) {
  return async (method, path, body, schema) => {
    const response = await fetch(API_URL + path, {
      method, redirect: "manual",
      headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body !== undefined && { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const json = response.status === 204 ? undefined : await response.json();
    if (json) {
      assert.equal(json.success, response.ok, "success matches the status");
      if (!response.ok) assert.ok(json.error.code && json.error.message);
    }
    if (schema && response.ok) schema.parse(json.data);
    return { status: response.status, json, data: json?.data, code: json?.error?.code };
  };
}

export const eventInput = (over = {}) => ({
  name: "Test Security Night", description: "", date: "2027-01-20", startTime: "09:00", endTime: "18:00", venue: "Test Hall", capacity: 50, status: "LIVE", ...over,
});
let n = 0;
export const participantInput = (over = {}) => {
  const id = `${randomBytes(4).toString("hex")}${++n}`;
  return { name: `Person ${id}`, registrationNumber: `REG-${id}`, email: `${id}@example.com`, phone: "+91 98765 43210", college: "Test College", ...over };
};
export const goodieInput = (over = {}) => ({ name: `Item ${randomBytes(4).toString("hex")}`, description: "", initialStock: 10, maxPerParticipant: 1, lowStockAt: 2, staffCanIssue: true, ...over });

export async function make(admin, path, input) {
  const { status, data, json } = await admin.api("POST", path, input);
  assert.equal(status, 201, JSON.stringify(json));
  return data;
}
export const assign = async (admin, member, ...events) => {
  const { status, json } = await admin.api("PATCH", `/api/staff/${member.id}`, { name: member.name, email: member.email, role: "STAFF", assignedEventIds: events.map((e) => e.id) });
  assert.equal(status, 200, JSON.stringify(json));
};
/** An admin, a staff member with one event, and that event beside another. */
export async function world() {
  const [admin, staff] = await Promise.all([person("ADMIN"), person("STAFF")]);
  const event = await make(admin, "/api/events", eventInput());
  const other = await make(admin, "/api/events", eventInput({ name: "Other Event" }));
  await assign(admin, staff, event);
  return { admin, staff, event, other, base: `/api/events/${event.id}`, otherBase: `/api/events/${other.id}` };
}
export const tally = (list) => list.reduce((all, item) => ({ ...all, [item]: (all[item] ?? 0) + 1 }), {});
