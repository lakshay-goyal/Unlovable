import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@repo/db", "@repo/state-management", "@repo/ui-web"],
  typescript: {
    ignoreBuildErrors: true,
  },
};

export default nextConfig;
