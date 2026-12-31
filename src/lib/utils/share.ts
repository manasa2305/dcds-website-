import type { Metadata } from "next";

/** Shown when a page has no picture of its own. */
const picture = { url: "/share.jpg", width: 1200, height: 630, alt: "Byte, the DSCS robot, waving" };

/** What WhatsApp, Instagram and others show under a link. It replaces the whole of what a layout says, so every part is given. */
export const linkPreview = ({ title, description, url, image }: { title: string; description: string; url: string; image?: string | null }): Pick<Metadata, "openGraph" | "twitter"> => {
  const images = [image ? { url: image, alt: `Poster of ${title}` } : picture];
  return {
    openGraph: { type: "website", siteName: "DSCS Events", locale: "en_IN", title, description, url, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
};
