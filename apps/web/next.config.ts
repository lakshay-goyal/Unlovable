import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@repo/state-management"],
  typescript: {
    ignoreBuildErrors: true,
  },
};

export default nextConfig;
