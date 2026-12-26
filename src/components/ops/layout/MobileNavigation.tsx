"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import type { SessionUser } from "@/types";
import { Logo } from "../brand/Mark";
import { isAt, navFor } from "./nav";

/** The website's menu: black, over the whole screen, in large wide type. */
export function MobileNavigation({ user }: { user: SessionUser }) {
  const path = usePathname();
  const menu = useRef<HTMLDialogElement>(null);
  const close = () => menu.current?.close();
  return (
    <div className="lg:hidden">
      <button type="button" aria-label="Open menu" onClick={() => menu.current?.showModal()} className="grid size-11 place-items-center rounded-full bg-obsidian text-white">
        <Menu size={20} />
      </button>
      <dialog ref={menu} aria-label="Menu" className="ops-menu h-dvh max-h-none w-full max-w-none flex-col bg-obsidian px-5 py-4 text-white open:flex">
        <div className="flex items-center justify-between">
          <Logo />
          <button type="button" aria-label="Close menu" onClick={close} className="grid size-11 place-items-center rounded-full bg-white text-obsidian"><X size={20} /></button>
        </div>
        <nav aria-label="Main" className="mt-auto pt-8 pb-4">
          <ul>
            {navFor(user).map(({ href, label }) => (
              <li key={href} className="border-b border-white/20">
                <Link href={href} onClick={close} aria-current={isAt(path, href) ? "page" : undefined} className="display flex min-h-13 items-center justify-between py-2 text-[1.55rem] font-[420]! aria-[current=page]:font-[680]!">
                  {label}
                  {isAt(path, href) && <span aria-hidden className="size-2.5 rounded-full bg-white" />}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </dialog>
    </div>
  );
}
