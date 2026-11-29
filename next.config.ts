import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  // Former addresses of Qualité; the query string (?demo=1) is kept.
  async redirects() {
    return [
      { source: "/quality/corrections", destination: "/quality/rice/corrections", permanent: false },
      { source: "/quality/analysis/corrections", destination: "/quality/rice/corrections", permanent: false },
    ];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
