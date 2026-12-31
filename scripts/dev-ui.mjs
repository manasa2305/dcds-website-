/**
 * Runs the site for working on the participant portal's pages, without Supabase or any keys.
 *
 *   npm run dev:ui                    log in with any email and any password
 *   npm run dev:ui -- --port 3001     anything after -- goes to `next dev`
 *
 *   empty@example.com                 someone with no events, notifications or tickets
 *   new@example.com                   someone who still has to choose their own password
 *
 * A stand-in for Supabase's sign-in and for /api answers on this computer alone, with invented records that
 * are forgotten when it stops. Nothing under src knows about it, so none of this can reach the real site.
 * The organisers' pages aren't here. Their demo is `npm run dev`.
 */
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

const DAY = 86_400_000;
const instant = (ms) => new Date(ms).toISOString();
/** The date in India, some days from now. */
const date = (days) => new Date(Date.now() + 5.5 * 3_600_000 + days * DAY).toISOString().slice(0, 10);
const at = (days, clock) => `${date(days)}T${clock}:00+05:30`;
const ago = (hours) => instant(Date.now() - hours * 3_600_000);

// Records ------------------------------------------------------------------------------------

const profile = {
  id: "sample-me", name: "Sample Participant", email: "participant@example.com", phone: "9000000000", college: "VIT Chennai", department: "Computer Science", year: "2", studentNumber: "24BCE0000", createdAt: ago(900),
};

const event = (id, name, day, more) => ({
  id, name, description: "", eventDate: date(day), endDate: null, startTime: "09:00", endTime: "17:00", venue: "Sample Auditorium", currentStatus: "UPCOMING", registrationState: "CLOSED",
  bannerUrl: null, objectives: null, eligibility: null, eventFormat: null, organisingTeam: "DSCS, VIT Chennai", links: [], registrationOpensAt: at(day - 30, "09:00"), registrationClosesAt: at(day - 3, "18:00"),
  registrationFee: 0, paymentMethod: null, paymentUpiId: null, paymentInstructions: null, paymentDeadline: null, requireStudentNumber: true, teamMin: 1, teamMax: 1, registrationFields: [], ...more,
});
const fee = (amount, deadline) => ({ registrationFee: amount, paymentMethod: "UPI", paymentUpiId: "sample@upi", paymentInstructions: "Sample instructions. Write your registration number in the note.", paymentDeadline: deadline });

const events = [
  event("sample-live", "Sample Linux Day", 0, { description: "Sample event, happening today. A guided day at the command line, for people who have never opened one.", currentStatus: "LIVE", startTime: "08:00", endTime: "20:00", venue: "Sample Lab 1" }),
  event("sample-ctf", "Sample CTF Night", 6, {
    description: "Sample event. Jeopardy-style capture the flag for teams of two to four, over two days.\n\nWeb, crypto, forensics, reversing and pwn, from first steps to very hard.", endDate: date(7), endTime: "18:00", currentStatus: "REGISTRATION_CLOSED",
    objectives: "Practise on problems that are close to real ones.\nMeet people to play with after the event.", eligibility: "Open to every student. Bring your college ID.", eventFormat: "Jeopardy, 24 challenges, dynamic scoring.",
    links: [{ label: "Sample website", url: "https://example.com" }], teamMin: 2, teamMax: 4, ...fee(250, at(3, "18:00")),
  }),
  event("sample-web", "Sample Web Security Workshop", 12, { description: "Sample event. Finding and fixing the most common holes in web applications, with a lab for each.", currentStatus: "REGISTRATION_OPEN", registrationState: "OPEN", startTime: "10:00", endTime: "16:30", venue: "Sample Lab 3", ...fee(150, at(9, "18:00")) }),
  event("sample-re", "Sample Reverse Engineering Evening", 19, { description: "Sample event. Reading programs whose source nobody has.", currentStatus: "PAYMENT_VERIFICATION", startTime: "16:00", endTime: "20:00", venue: "Sample Seminar Hall", ...fee(100, at(16, "18:00")) }),
  event("sample-osint", "Sample OSINT Challenge", 26, { description: "Sample event you aren't registered for. How much can be found out from what is public?", currentStatus: "REGISTRATION_OPEN", registrationState: "OPEN", startTime: "13:00", venue: "Sample Main Hall" }),
  event("sample-crypto", "Sample Cryptography Day", -20, { description: "Sample event that is over. Talks on ciphers, old and new.", currentStatus: "COMPLETED", venue: "Sample Main Hall" }),
];

const receiptOf = (more) => ({ id: randomUUID(), amount: 0, paymentReference: "000000000000", receiptName: "sample-receipt.png", receiptType: "image/png", receiptSize: 184_320, status: "PENDING", rejectionReason: null, uploadedAt: ago(50), reviewedAt: null, ...more });
/** Every receipt sent for an event, newest first. */
const receipts = {
  "sample-ctf": [receiptOf({ amount: 250, status: "APPROVED", uploadedAt: ago(70), reviewedAt: ago(60) })],
  "sample-re": [receiptOf({ amount: 100, status: "REJECTED", rejectionReason: "Sample reason. The transaction number can't be read. Send a sharper picture.", uploadedAt: ago(30), reviewedAt: ago(8) })],
};
const registration = (eventId, number, more) => ({
  id: `registration-${eventId}`, eventId, code: `SAMPLE-${number}`, registrationNumber: `SAMPLE${number}`, registrationStatus: "CONFIRMED", paymentStatus: "NOT_REQUIRED", amountDue: 0,
  registrationData: { name: profile.name, email: profile.email, phone: profile.phone, college: profile.college, department: profile.department, year: profile.year, studentNumber: profile.studentNumber },
  submittedAt: ago(200), approvedAt: ago(60), createdAt: ago(200), ticketReady: true, fullName: profile.name, checkedInAt: null, checkIns: [], teamMates: [], ...more,
});
const registrations = [
  registration("sample-live", 1001),
  registration("sample-ctf", 1002, { paymentStatus: "APPROVED", amountDue: 250, registrationData: { teamName: "Sample Team", teamMembers: [{ name: "Sample Teammate One", email: null }, { name: "Sample Teammate Two", email: null }] } }),
  registration("sample-web", 1003, { registrationStatus: "PENDING", paymentStatus: "PENDING", amountDue: 150, approvedAt: null, ticketReady: false }),
  registration("sample-re", 1004, { registrationStatus: "PENDING", paymentStatus: "REJECTED", amountDue: 100, approvedAt: null, ticketReady: false }),
  registration("sample-crypto", 1005, { checkedInAt: at(-20, "09:12"), checkIns: [{ day: 1, slot: "MORNING", checkedInAt: at(-20, "09:12") }] }),
];

const milestone = (id, title, milestoneType, startAt, endAt = null, description = null) => {
  const now = Date.now();
  return { id, title, description, milestoneType, startAt, endAt, state: Date.parse(endAt ?? startAt) < now ? "COMPLETED" : Date.parse(startAt) <= now ? "CURRENT" : "UPCOMING" };
};
const session = (id, title, category, startAt, endAt, venue = null, description = null, notes = null) => ({ id, title, description, startAt, endAt, venue, category, notes });
const content = {
  "sample-ctf": {
    milestones: () => [
      milestone("m1", "Registration", "REGISTRATION_OPENS", at(-24, "09:00"), at(-3, "18:00")),
      milestone("m2", "Payment", "PAYMENT_DEADLINE", at(-10, "09:00"), at(3, "18:00"), "Send your receipt before this closes."),
      milestone("m3", "Online briefing", "BRIEFING", at(5, "19:00"), at(5, "20:00")),
      milestone("m4", "The CTF starts", "CTF_START", at(6, "10:00")),
      milestone("m5", "Last flags", "SUBMISSION_DEADLINE", at(7, "16:00")),
      milestone("m6", "Results", "RESULTS", at(7, "17:00")),
    ],
    schedule: [
      session("s1", "Check-in", "CHECK_IN", at(6, "09:00"), at(6, "09:45"), "Sample Lobby", null, "Have your QR code ready."),
      session("s2", "Welcome", "CEREMONY", at(6, "09:45"), at(6, "10:00"), "Sample Auditorium"),
      session("s3", "First round", "CHALLENGE", at(6, "10:00"), at(6, "18:00"), "Sample Auditorium", "All categories open. New challenges every two hours."),
      session("s4", "Lunch", "BREAK", at(6, "13:00"), at(6, "14:00"), "Sample Canteen"),
      session("s5", "Final round", "CHALLENGE", at(7, "09:00"), at(7, "16:00"), "Sample Auditorium"),
      session("s6", "Results and prizes", "CEREMONY", at(7, "17:00"), at(7, "18:00"), "Sample Auditorium"),
    ],
    rules: [
      { id: "r1", title: "Fair play", content: "Sample rule. Play only with your own team. Sharing flags or solutions ends the contest for both teams.", version: 2, updatedAt: ago(40) },
      { id: "r2", title: "What you may attack", content: "Sample rule. Only the challenges themselves. The platform, the network and other people's computers are out of bounds.", version: 1, updatedAt: ago(140) },
    ],
    resources: [
      { id: "l1", title: "Challenge platform", description: "Opens when the contest starts.", resourceType: "PLATFORM", resourceUrl: "https://example.com/platform" },
      { id: "l2", title: "Community chat", description: "Questions, and people looking for a team.", resourceType: "COMMUNITY", resourceUrl: "https://example.com/chat" },
      { id: "l3", title: "Handbook", description: null, resourceType: "HANDBOOK", resourceUrl: "https://example.com/handbook" },
    ],
  },
  "sample-live": {
    milestones: () => [milestone("m7", "Linux Day", "OTHER", at(0, "08:00"), at(0, "20:00"))],
    schedule: [session("s7", "First commands", "WORKSHOP", at(0, "09:00"), at(0, "12:00"), "Sample Lab 1"), session("s8", "Permissions and processes", "WORKSHOP", at(0, "14:00"), at(0, "17:00"), "Sample Lab 1")],
    rules: [], resources: [],
  },
};
const contentOf = (id) => {
  const found = content[id] ?? { milestones: () => [], schedule: [], rules: [], resources: [] };
  return { ...found, milestones: found.milestones() };
};

const about = (id) => ({ eventId: id, eventName: id && events.find((e) => e.id === id).name });
const announcements = [
  { id: "a1", ...about("sample-live"), title: "Sample: the lab has moved", content: "Sample announcement. Today's sessions are in Sample Lab 1, on the second floor.", category: "VENUE", priority: "URGENT", publishedAt: ago(2), isRead: false },
  { id: "a2", ...about("sample-ctf"), title: "Sample: categories are out", content: "Sample announcement. Web, crypto, forensics, reversing and pwn.\n\nEach has at least one challenge for beginners.", category: "CTF_UPDATE", priority: "HIGH", publishedAt: ago(26), isRead: false },
  { id: "a3", ...about(null), title: "Sample: welcome to the portal", content: "Sample announcement. Your tickets, schedules and updates are all in one place.", category: "GENERAL", priority: "NORMAL", publishedAt: ago(300), isRead: true },
];
const notification = (type, title, message, eventId, relatedUrl, hours, isRead = false) => ({ id: randomUUID(), ...about(eventId), title, message, type, relatedUrl, isRead, createdAt: ago(hours) });
const notifications = [
  notification("PAYMENT", "Your receipt wasn't accepted", "Sample notification. See why, and send a new one.", "sample-re", "/portal/events/sample-re/payment", 8),
  notification("CTF_UPDATE", "Categories are out", "Sample notification. The challenge categories have been announced.", "sample-ctf", "/portal/announcements/a2", 26),
  notification("PAYMENT", "Your payment is approved", "Sample notification. Your ticket is ready.", "sample-ctf", "/portal/my-events/sample-ctf", 60, true),
];

const field = (id, label, type, required, more) => ({ id, label, type, required, help: null, options: [], min: null, max: null, ...more });
const categories = [
  { id: "c1", name: "Payment", description: "Receipts, amounts and refunds.", isActive: true, displayOrder: 0, fields: [field("f1", "Transaction reference", "TEXT", false, { help: "Never a PIN or a card number." }), field("f2", "Paid on", "DATE", false)] },
  { id: "c2", name: "Registration and tickets", description: "Wrong details, a missing event, or a ticket that doesn't open.", isActive: true, displayOrder: 1, fields: [field("f3", "What is it about?", "SELECT", true, { options: ["My details", "My team", "My ticket"] })] },
  { id: "c3", name: "Something else", description: "Anything that fits nowhere else.", isActive: true, displayOrder: 2, fields: [] },
];
const FILES = { maxFileMb: 5, maxFiles: 3 };
const tickets = [];
function addTicket({ category, subject, description, contactEmail = profile.email, answers = [], status = "OPEN", hours = 0, replies = [] }) {
  const ticket = { id: randomUUID(), ticketNumber: `SAMPLE-${String(tickets.length + 1).padStart(5, "0")}`, categoryId: category.id, categoryName: category.name, subject, status, createdAt: ago(hours), updatedAt: ago(replies.at(-1)?.hours ?? hours), hasNewReply: replies.at(-1)?.from === "SUPPORT", description, contactEmail, canReply: true };
  tickets.unshift({ ticket, answers, attachments: [], activity: [], messages: replies.map((r) => ({ id: randomUUID(), senderRole: r.from, message: r.text, createdAt: ago(r.hours) })), ...FILES });
  return ticket;
}
addTicket({ category: categories[2], subject: "Sample: is there parking?", description: "Sample ticket. Can I come by car?", status: "RESOLVED", hours: 240, replies: [{ from: "SUPPORT", text: "Sample answer. Yes, behind the main building.", hours: 230 }] });
tickets[0].ticket.hasNewReply = false;
addTicket({ category: categories[1], subject: "Sample: my name is spelt wrong", description: "Sample ticket. My ticket has a letter missing.", status: "WAITING_FOR_USER", hours: 30, answers: [{ label: "What is it about?", value: "My details" }], replies: [{ from: "SUPPORT", text: "Sample answer. How should it be written?", hours: 5 }] });

/** What was uploaded while this ran, so it can be opened again. */
const files = new Map();
const picture = { type: "image/svg+xml", bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="420" height="560"><rect width="100%" height="100%" fill="#f1f1f1"/><text x="50%" y="50%" text-anchor="middle" font-family="sans-serif" font-size="28">Sample receipt</text></svg>') };

// Answers ------------------------------------------------------------------------------------

class Refusal extends Error {
  constructor(status, code, message) {
    super(message);
    Object.assign(this, { status, code });
  }
}
const need = (found) => {
  if (!found) throw new Refusal(404, "NOT_FOUND", "There is no such record in the sample data.");
  return found;
};
const eventOf = (id) => need(events.find((e) => e.id === id));
const registrationOf = (id) => need(registrations.find((r) => r.eventId === id));
const myEvent = (r) => {
  const { milestones } = contentOf(r.eventId);
  return { event: eventOf(r.eventId), registration: r, receipt: receipts[r.eventId]?.[0] ?? null, progress: { completed: milestones.filter((m) => m.state === "COMPLETED").length, total: milestones.length } };
};
const payment = (id) => {
  const r = registrationOf(id);
  return { registration: r, submissions: receipts[id] ?? [], canUpload: ["PENDING", "REJECTED"].includes(r.paymentStatus), reason: null };
};
const dashboard = () => ({
  events: registrations.map(myEvent), announcements: announcements.slice(0, 3),
  upcoming: [
    { id: "u1", eventId: "sample-ctf", eventName: "Sample CTF Night", title: "Online briefing", at: at(5, "19:00"), kind: "MILESTONE" },
    { id: "u2", eventId: "sample-ctf", eventName: "Sample CTF Night", title: "Check-in", at: at(6, "09:00"), kind: "SESSION" },
    { id: "u3", eventId: "sample-web", eventName: "Sample Web Security Workshop", title: "Payment deadline", at: at(9, "18:00"), kind: "DEADLINE" },
  ],
});
async function sendReceipt(id, form) {
  const r = registrationOf(id);
  const file = need(form.get("receipt"));
  const sent = receiptOf({ amount: r.amountDue, paymentReference: form.get("reference") || null, receiptName: file.name, receiptType: file.type, receiptSize: file.size, uploadedAt: ago(0) });
  files.set(sent.id, { type: file.type, bytes: Buffer.from(await file.arrayBuffer()) });
  receipts[id] = [sent, ...(receipts[id] ?? []).map((old) => (old.status === "PENDING" ? { ...old, status: "SUPERSEDED" } : old))];
  r.paymentStatus = "PENDING";
  return payment(id);
}
const ticketOf = (id) => need(tickets.find((t) => t.ticket.id === id));
function reply(id, message) {
  const found = ticketOf(id);
  const sent = { id: randomUUID(), senderRole: "USER", message, createdAt: ago(0) };
  found.messages.push(sent);
  Object.assign(found.ticket, { status: "OPEN", updatedAt: sent.createdAt, hasNewReply: false });
  return { id: sent.id };
}
async function attach(id, form) {
  const file = need(form.get("file"));
  const kept = { id: randomUUID(), messageId: form.get("messageId"), originalFilename: file.name, mimeType: file.type, fileSize: file.size, createdAt: ago(0) };
  files.set(kept.id, { type: file.type, bytes: Buffer.from(await file.arrayBuffer()) });
  ticketOf(id).attachments.push(kept);
}
const openTicket = (id) => {
  const found = ticketOf(id);
  found.ticket.hasNewReply = false;
  return found;
};
const createTicket = ({ categoryId, answers = {}, ...rest }) => {
  const category = need(categories.find((c) => c.id === categoryId));
  return addTicket({ ...rest, category, answers: category.fields.flatMap((f) => (answers[f.id] ? [{ label: f.label, value: answers[f.id] }] : [])) });
};
const read = (list, id) => Object.assign(need(list.find((entry) => entry.id === id)), { isRead: true });
const none = { events: [], announcements: [], upcoming: [] };

/** Method and path, with `:id` for what differs. Each gets the id, the body, and whether to answer as someone without any records. */
const routes = {
  "GET /api/public/events": () => ({ events, announcements: announcements.filter((a) => !a.eventId) }),
  "GET /api/public/events/:id": (id) => ({ event: eventOf(id), ...contentOf(id), announcements: announcements.filter((a) => a.eventId === id) }),
  "GET /api/portal/me": () => profile,
  "PATCH /api/portal/me": (_, { phone }) => Object.assign(profile, { phone }),
  "GET /api/portal/dashboard": (_, __, empty) => (empty ? none : dashboard()),
  "GET /api/portal/my-events": (_, __, empty) => (empty ? [] : registrations.map(myEvent)),
  "GET /api/portal/events/:id": eventOf,
  "GET /api/portal/events/:id/registration": (id) => registrations.find((r) => r.eventId === id) ?? null,
  "GET /api/portal/events/:id/pass": (id) => ({ code: `${registrationOf(id).code}-${randomUUID()}`, refreshInMs: 20_000, validForMs: 30_000 }),
  "GET /api/portal/events/:id/payment": payment,
  "POST /api/portal/events/:id/payment/receipt": sendReceipt,
  "POST /api/portal/events/:id/payment/resubmit": sendReceipt,
  "GET /api/portal/events/:id/milestones": (id) => ({ milestones: contentOf(id).milestones, ...myEvent(registrationOf(id)).progress }),
  "GET /api/portal/events/:id/schedule": (id) => contentOf(id).schedule,
  "GET /api/portal/events/:id/resources": (id) => contentOf(id).resources,
  "GET /api/portal/events/:id/rules": (id) => contentOf(id).rules,
  "GET /api/portal/payments/:id/receipt": (id) => ({ url: `${address}/files/${id}` }),
  "GET /api/portal/announcements": (_, __, empty) => (empty ? [] : announcements),
  "GET /api/portal/announcements/:id": (id) => need(announcements.find((a) => a.id === id)),
  "POST /api/portal/announcements/:id/read": (id) => read(announcements, id),
  "GET /api/portal/notifications": (_, __, empty) => (empty ? { notifications: [], unread: 0 } : { notifications, unread: notifications.filter((n) => !n.isRead).length }),
  "PATCH /api/portal/notifications/:id/read": (id) => read(notifications, id),
  "POST /api/portal/notifications/read": () => notifications.forEach((n) => (n.isRead = true)),
  "GET /api/portal/support/categories": () => ({ categories, ...FILES }),
  "GET /api/portal/support/tickets": (_, __, empty) => (empty ? [] : tickets.map((t) => t.ticket)),
  "POST /api/portal/support/tickets": (_, body) => createTicket(body),
  "GET /api/portal/support/tickets/:id": openTicket,
  "POST /api/portal/support/tickets/:id/messages": (id, { message }) => reply(id, message),
  "POST /api/portal/support/tickets/:id/attachments": attach,
  "GET /api/portal/support/attachments/:id": (id) => ({ url: `${address}/files/${id}` }),
};
const patterns = Object.entries(routes).map(([route, answer]) => {
  const [method, path] = route.split(" ");
  return { method, path: new RegExp(`^${path.replace(":id", "([^/]+)")}$`), answer };
});

// Sign-in ------------------------------------------------------------------------------------

const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const userOf = (email) => ({ id: "sample-me", aud: "authenticated", role: "authenticated", email, app_metadata: {}, user_metadata: {}, identities: [], created_at: profile.createdAt });
function newSession(email) {
  const lasts = 7 * 86_400;
  const expires = Math.floor(Date.now() / 1000) + lasts;
  // Looks like a real token, and is worth nothing anywhere: its signature is a word.
  const token = `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub: "sample-me", email, role: "authenticated", aud: "authenticated", exp: expires })}.${Buffer.from("sample").toString("base64url")}`;
  return { access_token: token, token_type: "bearer", expires_in: lasts, expires_at: expires, refresh_token: Buffer.from(email).toString("base64url"), user: userOf(email) };
}
/** Who is asking, from the token they were given. */
function emailOf(headers) {
  try {
    return JSON.parse(Buffer.from(headers.authorization.split(".")[1], "base64url").toString()).email;
  } catch {}
}
const chosen = new Set();
const signIn = {
  "POST /auth/v1/token": (body, _, query) => newSession(query.get("grant_type") === "refresh_token" ? Buffer.from(body.refresh_token, "base64url").toString() : body.email),
  "GET /auth/v1/user": (_, email) => userOf(email),
  "PUT /auth/v1/user": (_, email) => {
    chosen.add(email);
    return userOf(email);
  },
  "POST /auth/v1/logout": () => ({}),
  "POST /auth/v1/recover": () => ({}),
};

// The server ---------------------------------------------------------------------------------

function answerTo(method, path, query, headers, body) {
  const email = emailOf(headers);
  const auth = signIn[`${method} ${path}`];
  if (auth) return auth(body, email, query);
  if (path === "/api/session") throw new Refusal(403, "FORBIDDEN", "The organisers' pages have a demo of their own: npm run dev.");
  const route = patterns.find((p) => p.method === method && p.path.test(path));
  if (!route) throw new Refusal(501, "NOT_IMPLEMENTED", "This isn't part of the sample data. See scripts/dev-ui.mjs.");
  if (path.startsWith("/api/portal")) {
    if (!email) throw new Refusal(401, "UNAUTHENTICATED", "Sign in first.");
    if (email.startsWith("new@") && !chosen.has(email)) throw new Refusal(403, "PASSWORD_CHANGE_REQUIRED", "Choose your own password first.");
  }
  return route.answer(decodeURIComponent(route.path.exec(path)[1] ?? ""), body, Boolean(email?.startsWith("empty@")));
}

const server = createServer(async (request, response) => {
  const { origin } = request.headers;
  // Only pages from this computer may read the answers.
  if (origin && ["localhost", "127.0.0.1"].includes(new URL(origin).hostname)) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE");
    response.setHeader("Access-Control-Allow-Headers", request.headers["access-control-request-headers"] ?? "*");
  }
  if (request.method === "OPTIONS") return response.writeHead(204).end();
  const { pathname, searchParams } = new URL(request.url, address);
  if (pathname.startsWith("/files/")) {
    const { type, bytes } = files.get(pathname.slice(7)) ?? picture;
    return response.writeHead(200, { "Content-Type": type }).end(bytes);
  }
  const json = (status, value) => response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(value));
  try {
    const chunks = await request.toArray();
    const type = request.headers["content-type"] ?? "";
    const raw = Buffer.concat(chunks);
    const body = type.startsWith("multipart/") ? await new Response(raw, { headers: { "Content-Type": type } }).formData() : raw.length ? JSON.parse(raw.toString()) : {};
    const data = await answerTo(request.method, pathname, searchParams, request.headers, body);
    json(200, pathname.startsWith("/auth/") ? data : { data: data ?? null });
  } catch (error) {
    if (!(error instanceof Refusal)) console.error(error);
    json(error.status ?? 500, { error: { code: error.code ?? "SERVER", message: error.message } });
  }
});

server.listen(0, "127.0.0.1");
await new Promise((ready) => server.once("listening", ready));
const address = `http://127.0.0.1:${server.address().port}`;

console.log("Participant portal with sample data. Log in at /portal/login with any email and any password.\nempty@example.com has no records, and new@example.com must choose a password first.\n");
const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", ...process.argv.slice(2)], {
  stdio: "inherit",
  // These win over .env.local, so sample records never mix with a real project.
  env: { ...process.env, NEXT_PUBLIC_API_MODE: "live", NEXT_PUBLIC_API_BASE_URL: address, NEXT_PUBLIC_SUPABASE_URL: address, NEXT_PUBLIC_SUPABASE_ANON_KEY: "sample", SUPABASE_SERVICE_ROLE_KEY: "" },
});
next.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => next.kill(signal));
