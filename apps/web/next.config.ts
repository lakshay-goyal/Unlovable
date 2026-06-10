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
};

export default nextConfig;
