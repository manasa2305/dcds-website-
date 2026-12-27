import { Boxes, CalendarDays, ChartNoAxesColumn, Gift, KeyRound, LayoutGrid, LifeBuoy, Megaphone, ReceiptText, ScanLine, Settings, Users, type LucideIcon } from "lucide-react";
import { can, type Permission } from "@/lib/permissions";
import type { SessionUser } from "@/types";

type Item = { href: string; label: string; icon: LucideIcon; needs?: Permission };

export const nav: Item[] = [
  { href: "/ops/dashboard", label: "Overview", icon: LayoutGrid },
  { href: "/ops/events", label: "Events", icon: CalendarDays },
  { href: "/ops/participants", label: "Participants", icon: Users },
  { href: "/ops/accounts", label: "Participant accounts", icon: KeyRound, needs: "accounts:manage" },
  { href: "/ops/attendance", label: "Attendance", icon: ScanLine },
  { href: "/ops/goodies", label: "Goodies inventory", icon: Boxes, needs: "inventory:view" },
  { href: "/ops/distribution", label: "Distribution", icon: Gift },
  { href: "/ops/payments", label: "Payments", icon: ReceiptText, needs: "payments:review" },
  { href: "/ops/announcements", label: "Announcements", icon: Megaphone },
  { href: "/ops/support", label: "Support", icon: LifeBuoy },
  { href: "/ops/reports", label: "Reports", icon: ChartNoAxesColumn, needs: "reports:view" },
  { href: "/ops/settings", label: "Settings", icon: Settings },
];

export const navFor = (user: SessionUser) => nav.filter(({ needs }) => !needs || can(user, needs));
export const isAt = (path: string, href: string) => path === href || path.startsWith(`${href}/`);
/** Pages without an entry of their own in the menu. */
const inside: Pick<Item, "href" | "needs">[] = [{ href: "/ops/support/settings", needs: "support:manage" }];
/** False when this address belongs to a page the person may not open. */
export const mayOpen = (user: SessionUser, path: string) => [...nav, ...inside].every(({ href, needs }) => !needs || !isAt(path, href) || can(user, needs));
