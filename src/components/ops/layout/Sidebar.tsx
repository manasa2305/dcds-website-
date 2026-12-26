"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/lib/utils/cx";
import type { SessionUser } from "@/types";
import { Logo } from "../brand/Mark";
import { isAt, navFor } from "./nav";

export function Sidebar({ user }: { user: SessionUser }) {
  const path = usePathname();
  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col overflow-y-auto bg-obsidian px-4 py-6 text-white lg:flex">
      <Link href="/ops/dashboard" aria-label="DSCS EventOps, overview" className="px-3"><Logo /></Link>
      <nav aria-label="Main" className="mt-10">
        <ul className="space-y-1">
          {navFor(user).map(({ href, label, icon: Icon }) => {
            const here = isAt(path, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={here ? "page" : undefined}
                  className={cx("flex min-h-11 items-center gap-3 rounded-full px-4 transition-colors", here ? "bg-white font-medium text-obsidian" : "text-silver hover:bg-white/10 hover:text-white")}
                >
                  <Icon size={19} strokeWidth={1.8} aria-hidden />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <p className="mt-auto px-4 pt-8 text-sm text-silver">Department Society of Cyber Security, VIT Chennai</p>
    </aside>
  );
}
