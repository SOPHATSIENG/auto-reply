import { existsSync } from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';

// Next.js only loads .env files from apps/web; load the monorepo-root .env during local dev.
const rootEnvPath = path.resolve(process.cwd(), '../../.env');
if (existsSync(rootEnvPath)) {
  process.loadEnvFile(rootEnvPath);
}

const nextConfig: NextConfig = {
  env: {
    // Browser-safe API base URL only; secrets stay server-side.
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4141',
  },
};

export default nextConfig;
