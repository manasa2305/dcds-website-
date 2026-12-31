/** What WhatsApp and others are given when somebody shares a link. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, describe, test } from "node:test";
import { eventInput, make, person } from "./helpers.mjs";

const site = "https://events.example.com";
/** Reads a page as WhatsApp does, which looks only at the head. */
const read = async (path) => {
  const html = await (await fetch(process.env.API_URL + path, { headers: { "User-Agent": "WhatsApp/2.24.6.77 A" } })).text();
  const head = html.slice(0, html.indexOf("</head>"));
  return Object.fromEntries([...head.matchAll(/<meta (?:property|name)="((?:og|twitter):[^"]+|robots)" content="([^"]*)"/g)].map(([, name, value]) => [name, value]));
};
let admin;
before(async () => { admin = await person("ADMIN"); });
const event = async (over, settings) => {
  const made = await make(admin, "/api/events", eventInput(over));
  assert.equal((await admin.api("PATCH", `/api/ops/events/${made.id}/portal`, settings)).status, 200);
  return made;
};

describe("link previews", () => {
  test("an event shows its name, day, place and poster", async () => {
    const poster = "https://pictures.example.com/night.jpg";
    const made = await event({ name: `Capture <the> "Flag" & more`, description: `Bring a laptop.\n\n${"Learn to defend. ".repeat(20)}` }, { isPublished: true, bannerUrl: poster });
    const tags = await read(`/portal/events/${made.id}`);
    assert.equal(tags["og:title"], "Capture &lt;the&gt; &quot;Flag&quot; &amp; more");
    assert.match(tags["og:description"], /^20 January 2027, 9:00 am\. Test Hall\. Bring a laptop\. Learn to defend\..*…$/);
    assert.ok(tags["og:description"].length < 230);
    assert.deepEqual([tags["og:image"], tags["twitter:image"], tags["og:url"], tags["twitter:card"]], [poster, poster, `${site}/portal/events/${made.id}`, "summary_large_image"]);
    assert.match(tags.robots, /noindex/, "sharing doesn't put it in search engines");
  });

  test("without a poster, and on the front page, it is the society's picture, which is there", async () => {
    const made = await event({}, { isPublished: true });
    for (const path of [`/portal/events/${made.id}`, "/"]) assert.equal((await read(path))["og:image"], `${site}/share.jpg`, path);
    const picture = await fetch(`${process.env.API_URL}/share.jpg`);
    assert.deepEqual([picture.status, picture.headers.get("content-type")], [200, "image/jpeg"]);
    assert.ok((await picture.arrayBuffer()).byteLength < 300_000, "WhatsApp leaves out large pictures");
  });

  test("an event that isn't published gives nothing away", async () => {
    const made = await event({ name: "Secret Night" }, { isPublished: false });
    for (const id of [made.id, randomUUID(), "nonsense"]) {
      const answer = await fetch(`${process.env.API_URL}/portal/events/${id}`, { headers: { "User-Agent": "WhatsApp/2.24.6.77 A" } });
      assert.equal(answer.status, 200);
      assert.ok(!(await answer.text()).includes("Secret Night"));
      assert.equal((await read(`/portal/events/${id}`))["og:title"], "DSCS Events");
    }
  });
});
