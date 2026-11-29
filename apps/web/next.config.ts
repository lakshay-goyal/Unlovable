import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { config } from 'dotenv';

import type { NextConfig } from 'next';

config({ path: '../../.env', quiet: true });
config({ path: '.env.local', override: true, quiet: true });

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../');

const nextConfig: NextConfig = {
  // Emit a self-contained server (server.js + only the traced node_modules) so
  // the Docker runtime image ships ~200 MB instead of the whole hoisted
  // monorepo. outputFileTracingRoot points at the repo root so tracing follows
  // the workspace (@repo/*) symlinks correctly.
  output: 'standalone',
  outputFileTracingRoot: repoRoot,
  transpilePackages: [
    '@repo/auth',
    '@repo/service-integrations',
    '@repo/shared-types',
    '@repo/generation-display-formatters',
    '@repo/client-state',
    '@repo/ui-web',
    '@repo/validation-schemas',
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
