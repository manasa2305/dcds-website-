import type { Metadata, Viewport } from "next";
import { Hubot_Sans, Mona_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { Providers } from "@/components/ops/layout/Providers";
import { Stage } from "@/components/portal/stage/Stage";
import "../(ops)/ops.css";

// Not preloaded, for the reason given in the other layout.
const hubot = Hubot_Sans({ subsets: ["latin"], axes: ["wdth"], variable: "--font-hubot", preload: false });
const mona = Mona_Sans({ subsets: ["latin"], axes: ["wdth"], variable: "--font-mona", preload: false });

export const metadata: Metadata = {
  title: { default: "DSCS Events", template: "%s | DSCS Events" },
  description: "Events, CTFs and workshops of the Department Society of Cyber Security, VIT Chennai.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#050505" };

/** The participants' side. It has the look of the organisers' side, and none of its navigation. */
export default function PortalRootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${hubot.variable} ${mona.variable}`}>
      <body>
        <Providers>{children}</Providers>
        <Stage />
      </body>
    </html>
  );
}
