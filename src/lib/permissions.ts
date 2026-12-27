import type { SessionUser } from "@/types";

/**
 * Decides what is shown. It is not security: the backend must check every request.
 */
const adminOnly = ["events:manage", "participants:manage", "inventory:view", "reports:view", "staff:manage", "payments:review", "portal:manage", "accounts:manage", "support:manage"] as const;
export type Permission = (typeof adminOnly)[number];

export const can = (user: SessionUser, permission: Permission) => user.role === "ADMIN" && adminOnly.includes(permission);
