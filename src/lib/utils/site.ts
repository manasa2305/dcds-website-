import "server-only";

/** The site's own address, for links in emails. Vercel gives its production address by itself. Never taken from a request, which can claim any. */
export function siteAddress(): string | undefined {
  const site = process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  return site ? site.replace(/\/+$/, "") : undefined;
}
