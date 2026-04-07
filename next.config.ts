import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Bundle the app into a self-contained folder for Docker deployment
  output: "standalone",
  // Disable source maps so the browser Initiator tab cannot reveal source code
  productionBrowserSourceMaps: false,
  experimental: {
    serverSourceMaps: false,
  },
  logging: {
    fetches: {
      // Suppress noisy internal auth callback logs in development
      fullUrl: false,
    },
    incomingRequests: {
      ignore: [/^\/api\/auth\//],
    },
  },
};

export default nextConfig;
