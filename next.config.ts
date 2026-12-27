import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  async redirects() {
    return [
      { source: "/ops", destination: "/ops/dashboard", permanent: false },
      { source: "/portal", destination: "/portal/dashboard", permanent: false },
    ];
  },
  // Uploaded posters have an address on this site, and are kept in Supabase.
  async rewrites() {
    const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL;
    return supabase ? [{ source: "/posters/:path*", destination: `${supabase}/storage/v1/object/public/event-posters/:path*` }] : [];
  },
};

export default config;
