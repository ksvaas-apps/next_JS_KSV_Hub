import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
