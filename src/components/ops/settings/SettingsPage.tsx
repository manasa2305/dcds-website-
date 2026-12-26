"use client";

import { isMock } from "@/lib/api";
import { useEvents } from "@/lib/hooks/queries";
import { can } from "@/lib/permissions";
import { useUser } from "../layout/OpsShell";
import { Card, PageHeader } from "../ui/Card";
import { StaffSection } from "./StaffSection";

export function SettingsPage() {
  const user = useUser();
  const { data: events } = useEvents();
  const admin = can(user, "staff:manage");
  const facts = [
    ["Name", user.name],
    ["Email", user.email],
    ["Role", admin ? "Admin" : "Check-in staff"],
    ["Events", admin ? "All events" : events?.map((e) => e.name).join(", ") || "None yet"],
  ];
  return (
    <>
      <PageHeader title="Settings" />
      <div className="space-y-4">
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Your account">
            <dl className="grid grid-cols-[auto_1fr] gap-x-8 gap-y-2.5 [overflow-wrap:anywhere]">
              {facts.map(([term, value]) => <div key={term} className="contents"><dt className="text-muted">{term}</dt><dd>{value}</dd></div>)}
            </dl>
          </Card>
          <Card title="Where the data comes from">
            {isMock ? (
              <p>Demo data, invented and held in this browser tab. Nothing is saved, and reloading the page starts again. Set NEXT_PUBLIC_API_MODE to live to use the server.</p>
            ) : (
              <p>The EventOps server. Pages look for changes from other desks every 15 seconds.</p>
            )}
          </Card>
        </div>
        {admin && <StaffSection />}
      </div>
    </>
  );
}
