import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@repo/ui-web"],
  typescript: {
    ignoreBuildErrors: true,
  },
};

export default nextConfig;
