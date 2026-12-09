import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every dashboard page shows live, per-user data, so pages render on each request.
  cacheComponents: false,
  experimental: {
    serverActions: {
      // Product photo uploads (5 MB max, plus form overhead)
      bodySizeLimit: "6mb",
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  poweredByHeader: false,
  devIndicators: false,
};

export default nextConfig;
