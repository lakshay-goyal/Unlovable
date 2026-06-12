import { config } from 'dotenv';

import type { NextConfig } from 'next';

config({ path: '../../.env', quiet: true });
config({ path: '.env.local', override: true, quiet: true });

const nextConfig: NextConfig = {
  transpilePackages: [
    '@repo/auth',
    '@repo/config',
    '@repo/types',
    '@repo/product-formatters',
    '@repo/state-management',
    '@repo/ui-web',
  ],
  typescript: {
    ignoreBuildErrors: true,
  },
  // Behind CloudFront the Next.js image optimizer (`/_next/image`) returns 400:
  // the CDN does not forward the `url`/`w`/`q` query string to the origin. Serve
  // images as-is from /public so CloudFront can cache and deliver them directly.
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
