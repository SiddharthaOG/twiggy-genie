import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["postgres"],
  poweredByHeader: false,
  agentRules: false,
  experimental: {
    serverActions: { bodySizeLimit: "1mb" },
    agentUpgrade: false,
  },
};

export default nextConfig;
