#!/usr/bin/env node
/**
 * Concurrency Proof Script for DSCS EventOps (Requirement 1).
 *
 * Fires 100+ concurrent check-in requests AND 500 concurrent registration requests
 * (against an event with capacity 50) across TWO separate server processes hitting
 * the same Supabase PostgreSQL database.
 *
 * Usage:
 *   1. Start two instances of the app pointing at the same Supabase database:
 *        PORT=3001 npm run start
 *        PORT=3002 npm run start
 *   2. Run this script with an admin bearer token (or set ADMIN_TOKEN env var):
 *        node scripts/concurrency-proof.mjs \
 *          --urls http://localhost:3001,http://localhost:3002 \
 *          --token "$ADMIN_TOKEN" \
 *          --checkin-requests 120 \
 *          --capacity 50 \
 *          --reg-requests 500 \
 *          --out concurrency-proof-report.json
 */

import { writeFileSync } from "node:fs";

function arg(name, fallback) {
  const idx = process.argv.indexOf(`--${name}`);
  return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

const urls = arg("urls", "http://localhost:3001,http://localhost:3002")
  .split(",")
  .map((u) => u.trim().replace(/\/$/, ""))
  .filter(Boolean);
const token = arg("token", process.env.ADMIN_TOKEN ?? "");
const checkInRequests = Number(arg("checkin-requests", "120"));
const capacity = Number(arg("capacity", "50"));
const regRequests = Number(arg("reg-requests", "500"));
const outPath = arg("out", "");

if (!token) {
  console.error("Missing admin bearer token. Pass --token <JWT> or set ADMIN_TOKEN.");
  process.exit(1);
}
if (urls.length < 1) {
  console.error("Provide at least one server URL via --urls.");
  process.exit(1);
}

const headers = {
  "Content-Type": "application/json",
  Accept: "application/json",
  Authorization: `Bearer ${token}`,
};

async function call(baseUrl, method, path, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json, baseUrl };
}

function tally(values) {
  const counts = {};
  for (const v of values) counts[v] = (counts[v] ?? 0) + 1;
  return counts;
}

async function run() {
  const startedAt = new Date().toISOString();
  console.log("=== DSCS EventOps Concurrency Proof ===");
  console.log(`Server instances (${urls.length}): ${urls.join(", ")}`);
  console.log(`Check-in race:     ${checkInRequests} concurrent requests (QR + MANUAL mixed)`);
  console.log(`Capacity race:     ${regRequests} concurrent registrations for capacity ${capacity}`);
  console.log("");

  // 1. Create a fresh test event with exact target capacity
  const eventName = `Concurrency Proof ${Date.now()}`;
  const created = await call(urls[0], "POST", "/api/events", {
    name: eventName,
    description: "Automated concurrency test event.",
    date: "2027-01-20",
    startTime: "10:00",
    endTime: "18:00",
    venue: "Audit Hall",
    capacity,
    status: "LIVE",
  });
  if (created.status !== 201 || !created.json?.data?.id) {
    console.error("Failed to create test event:", created.status, JSON.stringify(created.json));
    process.exit(1);
  }
  const eventId = created.json.data.id;
  console.log(`Created event: ${eventId} (${eventName}, capacity=${capacity})`);

  // 2. Register 1 seed participant for the duplicate check-in race
  const seed = await call(urls[0], "POST", `/api/events/${eventId}/participants`, {
    name: "Race Target Attendee",
    registrationNumber: `RACE-SEED-${Date.now()}`,
    email: `race-seed-${Date.now()}@example.test`,
    phone: "9876543210",
    college: "DSCS Test",
  });
  if (seed.status !== 201 || !seed.json?.data?.id) {
    console.error("Failed to create seed participant:", seed.status, JSON.stringify(seed.json));
    process.exit(1);
  }
  const p = seed.json.data;
  console.log(`Created seed participant: ${p.id} (${p.code})`);

  // 3. Fire N concurrent check-ins across ALL server instances (alternating QR + MANUAL)
  console.log(`\n[1/2] Firing ${checkInRequests} concurrent check-ins across ${urls.length} server process(es)...`);
  const ciStart = Date.now();
  const checkInResults = await Promise.all(
    Array.from({ length: checkInRequests }, (_, i) => {
      const targetUrl = urls[i % urls.length];
      return i % 2 === 0
        ? call(targetUrl, "POST", `/api/events/${eventId}/attendance/scan`, { token: p.qrToken })
        : call(targetUrl, "POST", `/api/events/${eventId}/attendance/check-in`, { participantId: p.id });
    }),
  );
  const ciMs = Date.now() - ciStart;

  const ciOutcomes = tally(checkInResults.map((r) => r.json?.data?.outcome ?? `HTTP_${r.status}`));
  const uniqueTimestamps = new Set(
    checkInResults.map((r) => r.json?.data?.participant?.attendance?.checkedInAt).filter(Boolean),
  );
  const duplicateSampleMsg = checkInResults.find((r) => r.json?.data?.outcome === "ALREADY_CHECKED_IN")?.json?.message;

  console.log(`Finished in ${ciMs} ms`);
  console.log("Outcome tally:", ciOutcomes);
  console.log("Unique checkedInAt timestamps:", uniqueTimestamps.size);
  console.log("Sample duplicate message:", duplicateSampleMsg);

  const checkInPassed =
    ciOutcomes.CHECKED_IN === 1 &&
    ciOutcomes.ALREADY_CHECKED_IN === checkInRequests - 1 &&
    uniqueTimestamps.size === 1;

  // 4. Fire M concurrent registrations for the remaining (capacity - 1) seats across ALL server instances
  const remainingSeats = capacity - 1;
  console.log(`\n[2/2] Firing ${regRequests} concurrent registrations for ${remainingSeats} remaining seats (total capacity=${capacity})...`);
  const regStart = Date.now();
  const stamp = Date.now();
  const regResults = await Promise.all(
    Array.from({ length: regRequests }, (_, i) => {
      const targetUrl = urls[i % urls.length];
      return call(targetUrl, "POST", `/api/events/${eventId}/participants`, {
        name: `Load Attendee ${i + 1}`,
        registrationNumber: `LOAD-${stamp}-${i + 1}`,
        email: `load-${stamp}-${i + 1}@example.test`,
        phone: `90000${String(i).padStart(5, "0")}`,
        college: "DSCS Load Test",
      });
    }),
  );
  const regMs = Date.now() - regStart;

  const regTally = tally(regResults.map((r) => r.json?.error?.code ?? `HTTP_${r.status}`));
  const eventAfter = await call(urls[0], "GET", `/api/events/${eventId}`);
  const finalRegisteredCount = eventAfter.json?.data?.registeredCount;

  console.log(`Finished in ${regMs} ms`);
  console.log("Response tally:", regTally);
  console.log(`Final DB registeredCount: ${finalRegisteredCount} / ${capacity}`);

  const capacityPassed =
    regTally.HTTP_201 === remainingSeats &&
    regTally.LIMIT_REACHED === regRequests - remainingSeats &&
    finalRegisteredCount === capacity;

  const report = {
    startedAt,
    finishedAt: new Date().toISOString(),
    serverUrls: urls,
    eventId,
    checkInRace: {
      requests: checkInRequests,
      durationMs: ciMs,
      tally: ciOutcomes,
      uniqueTimestamps: uniqueTimestamps.size,
      sampleDuplicateMessage: duplicateSampleMsg,
      passed: checkInPassed,
    },
    capacityRace: {
      capacity,
      seedParticipants: 1,
      remainingSeats,
      requests: regRequests,
      durationMs: regMs,
      tally: regTally,
      finalRegisteredCount,
      passed: capacityPassed,
    },
  };

  if (outPath) {
    writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    console.log(`\nSaved JSON proof report to ${outPath}`);
  }

  console.log("\n=== RESULT ===");
  console.log(`Duplicate check-in prevention: ${checkInPassed ? "PASS" : "FAIL"}`);
  console.log(`Capacity enforcement:          ${capacityPassed ? "PASS" : "FAIL"}`);

  if (!checkInPassed || !capacityPassed) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("Concurrency proof failed:", err);
  process.exit(1);
});
