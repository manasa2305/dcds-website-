import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, describe, test } from "node:test";
import * as p from "../../src/types/portal.ts";
import { assign, direct, eventInput, files, make, participant, service, world } from "./helpers.mjs";

const { API_URL } = process.env;
let w, asha, event, other;
before(async () => {
  [w, asha] = await Promise.all([world(), participant()]);
  [event, other] = await Promise.all([1, 2].map(() => make(w.admin, "/api/events", eventInput())));
  await assign(w.admin, w.staff, w.event, event);
});

async function send(token, bytes, id = event.id) {
  const form = new FormData();
  if (bytes) form.set("poster", new File([bytes], "poster.png", { type: "image/png" }));
  const response = await fetch(`${API_URL}/api/ops/events/${id}/poster`, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form });
  return { status: response.status, ...(await response.json()) };
}
const stored = async (id = event.id) => (await service.storage.from("event-posters").list(id)).data.map((f) => `/posters/${id}/${f.name}`);
const settings = (input) => w.admin.api("PATCH", `/api/ops/events/${event.id}/portal`, input, p.portalSettingsSchema);

describe("posters", () => {
  test("an uploaded poster is shown to everyone, and the next one takes its place", async () => {
    await settings({ isPublished: true, objectives: "Learn" });
    const first = await send(w.admin.token, files.png);
    assert.equal(first.status, 201, JSON.stringify(first));
    assert.match(first.data.bannerUrl, new RegExp(`^/posters/${event.id}/[0-9a-f-]{36}\\.png$`));
    assert.equal(first.data.objectives, "Learn", "the rest stays");

    const picture = await fetch(API_URL + first.data.bannerUrl);
    assert.deepEqual([picture.status, picture.headers.get("content-type")], [200, "image/png"]);
    assert.deepEqual(Buffer.from(await picture.arrayBuffer()), files.png);
    assert.equal((await asha.api("GET", `/api/public/events/${event.id}`)).data.event.bannerUrl, first.data.bannerUrl);

    const second = await send(w.admin.token, files.png);
    assert.notEqual(second.data.bannerUrl, first.data.bannerUrl);
    assert.deepEqual(await stored(), [second.data.bannerUrl], "the old file is gone");
    await settings({ objectives: "Learn more" });
    assert.deepEqual(await stored(), [second.data.bannerUrl], "saving something else leaves it");

    assert.equal((await settings({ bannerUrl: "https://example.com/poster.png" })).data.bannerUrl, "https://example.com/poster.png");
    assert.deepEqual(await stored(), []);
    await send(w.admin.token, files.png);
    assert.equal((await settings({ bannerUrl: null })).data.bannerUrl, null);
    assert.deepEqual(await stored(), []);
  });

  test("only admins can, through the site or past it", async () => {
    for (const [token, status] of [[undefined, 401], [w.staff.token, 403], [asha.token, 403]]) assert.equal((await send(token, files.png)).status, status);
    for (const db of [w.staff.db, asha.db, direct()]) {
      const box = db.storage.from("event-posters");
      assert.ok((await box.upload(`${event.id}/${randomUUID()}.png`, files.png, { contentType: "image/png" })).error);
      assert.deepEqual((await box.list(event.id)).data ?? [], []);
    }
    assert.deepEqual(await stored(), []);
  });

  test("what isn't a picture, is too large or belongs to no event is refused, and nothing is kept", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    for (const bytes of [undefined, files.pdf, svg, Buffer.concat([files.png, Buffer.alloc(4 * 1024 * 1024)])]) assert.equal((await send(w.admin.token, bytes, other.id)).status, 422);
    assert.equal((await send(w.admin.token, files.png, randomUUID())).status, 404);
    assert.deepEqual(await stored(other.id), []);
    // Only an upload may set an address on this site.
    for (const bannerUrl of ["/posters/../api/session", "javascript:alert(1)", `/posters/${event.id}/${randomUUID()}.png`]) assert.equal((await settings({ bannerUrl })).status, 422);
  });
});
