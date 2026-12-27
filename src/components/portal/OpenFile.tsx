"use client";

import { useState, type ReactNode } from "react";
import { messageOf } from "@/lib/api";

/** Asks for an address that works for a minute, then opens it. The tab is opened by the click itself, because browsers block one that opens a moment later. */
export function OpenFile({ ask, children }: { ask: () => Promise<{ url: string }>; children: ReactNode }) {
  const [problem, setProblem] = useState<string>();
  return (
    <>
      <button type="button" className="link text-left text-sm font-medium [overflow-wrap:anywhere]" onClick={async () => {
        setProblem(undefined);
        const tab = window.open("", "_blank");
        try {
          const { url } = await ask();
          if (tab) {
            tab.opener = null;
            tab.location.href = url;
          }
        } catch (error) {
          tab?.close();
          setProblem(messageOf(error));
        }
      }}>{children}</button>
      {problem && <span role="alert" className="block text-sm">{problem}</span>}
    </>
  );
}
