import type { Metadata, Viewport } from "next";
import { Hubot_Sans, Mona_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { Providers } from "@/components/ops/layout/Providers";
import { linkPreview } from "@/lib/utils/share";
import { siteAddress } from "@/lib/utils/site";
import "../(ops)/ops.css";

// Not preloaded, for the reason given in the other layout.
const hubot = Hubot_Sans({ subsets: ["latin"], axes: ["wdth"], variable: "--font-hubot", preload: false });
const mona = Mona_Sans({ subsets: ["latin"], axes: ["wdth"], variable: "--font-mona", preload: false });

const description = "Events, CTFs and workshops of the Department Society of Cyber Security, VIT Chennai.";
const site = siteAddress();

export const metadata: Metadata = {
  // Previews need whole addresses, and this is what the paths in them start with.
  metadataBase: site ? new URL(site) : undefined,
  title: { default: "DSCS Events", template: "%s | DSCS Events" },
  description,
  ...linkPreview({ title: "DSCS Events", description, url: "/" }),
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#050505" };

/** The participants' side. It has the look of the organisers' side, and none of its navigation. */
export default function PortalRootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${hubot.variable} ${mona.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
