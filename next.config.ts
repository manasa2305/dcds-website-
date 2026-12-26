import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  async redirects() {
    return [
      { source: "/ops", destination: "/ops/dashboard", permanent: false },
      { source: "/portal", destination: "/portal/dashboard", permanent: false },
    ];
  },
};

export default config;
