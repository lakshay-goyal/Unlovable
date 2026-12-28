import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // The preview is opened through the sandbox's public host, not localhost.
  allowedDevOrigins: ['*.e2b.app'],
  images: { remotePatterns: [{ protocol: 'https', hostname: '**' }] },
};

export default nextConfig;
