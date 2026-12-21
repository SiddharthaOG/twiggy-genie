import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["postgres"],
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "1mb" } }
};

export default nextConfig;
