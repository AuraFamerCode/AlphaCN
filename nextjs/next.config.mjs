import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Development builds use their own directory so they never
  // overwrite a production build that the integration tests start.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  outputFileTracingRoot: projectRoot,
  poweredByHeader: false,
  eslint: { ignoreDuringBuilds: true },
  // Prisma ships native query engines; keep it out of the bundler.
  serverExternalPackages: ['@prisma/client', 'prisma'],
  webpack(config, { dev }) {
    if (dev) {
      // Fewer file watchers in development, which keeps reloads cheap.
      config.watchOptions = { ...config.watchOptions, ignored: ['**/node_modules/**', '**/.next*/**', '**/data/**'] };
    }
    return config;
  },
};

export default nextConfig;
