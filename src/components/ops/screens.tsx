"use client";

import { Overview } from "./dashboard/Overview";
import { EventGate } from "./layout/EventGate";

/** The pages about one event, each given the current one. Kept here so the routes can stay server components with titles. */
export const OverviewScreen = () => <EventGate>{(event) => <Overview event={event} />}</EventGate>;
