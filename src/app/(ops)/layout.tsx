import type { Metadata, Viewport } from "next";
import { Hubot_Sans, Mona_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { Providers } from "@/components/ops/layout/Providers";
import "./ops.css";

// Not preloaded: on a slow connection they would hold back the code that shows the page. The text is there in a plain font until they come.
const hubot = Hubot_Sans({ subsets: ["latin"], axes: ["wdth"], variable: "--font-hubot", preload: false });
const mona = Mona_Sans({ subsets: ["latin"], axes: ["wdth"], variable: "--font-mona", preload: false });

export const metadata: Metadata = {
  title: { default: "EventOps, DSCS", template: "%s | EventOps, DSCS" },
  description: "Event operations for the Department Society of Cyber Security, VIT Chennai.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#050505" };

/**
 * A root layout of its own. The public website belongs in a sibling group, such as
 * (site), with its own html, header, footer and canvas, so neither can leak into the other.
 */
export default function OpsRootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${hubot.variable} ${mona.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
