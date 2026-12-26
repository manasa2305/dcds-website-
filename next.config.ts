import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  async redirects() {
    // This repository has no public home page yet. Remove "/" from here when one is added.
    return [
      { source: "/", destination: "/ops/dashboard", permanent: false },
      { source: "/ops", destination: "/ops/dashboard", permanent: false },
      { source: "/portal", destination: "/portal/dashboard", permanent: false },
    ];
  },
};

export default config;
