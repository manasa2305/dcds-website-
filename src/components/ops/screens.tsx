"use client";

import { useSearchParams } from "next/navigation";
import { AttendancePage } from "./attendance/AttendancePage";
import { ScannerPage } from "./attendance/ScannerPage";
import { Overview } from "./dashboard/Overview";
import { DistributionPage } from "./distribution/DistributionPage";
import { GoodieScannerPage } from "./distribution/GoodieScannerPage";
import { GoodiesPage } from "./goodies/GoodiesPage";
import { EventGate } from "./layout/EventGate";
import { ParticipantsPage } from "./participants/ParticipantsPage";
import { ReportsPage } from "./reports/ReportsPage";

/** The pages about one event, each given the current one. Kept here so the routes can stay server components with titles. */
export const OverviewScreen = () => <EventGate>{(event) => <Overview event={event} />}</EventGate>;
export const AttendanceScreen = () => <EventGate>{(event) => <AttendancePage event={event} />}</EventGate>;
export const ScannerScreen = () => <EventGate>{(event) => <ScannerPage event={event} />}</EventGate>;
export const GoodiesScreen = () => <EventGate>{(event) => <GoodiesPage event={event} />}</EventGate>;
export const DistributionScreen = () => <EventGate>{(event) => <DistributionPage event={event} />}</EventGate>;
export const GoodieScannerScreen = () => <EventGate>{(event) => <GoodieScannerPage event={event} />}</EventGate>;
export const ReportsScreen = () => <EventGate>{(event) => <ReportsPage event={event} />}</EventGate>;

export function ParticipantsScreen() {
  const search = useSearchParams().get("q") ?? "";
  // A new search from the top bar starts the page again with it.
  return <EventGate>{(event) => <ParticipantsPage key={search} event={event} search={search} />}</EventGate>;
}
