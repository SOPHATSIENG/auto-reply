import { existsSync } from 'node:fs';
import path from 'node:path';

// Next.js loads .env files from apps/web only. The shared local secrets (API_WRITE_TOKEN,
// API_INTERNAL_URL) live in the monorepo-root .env, and next.config.ts loading it does not reach
// route-handler workers. Read it here, once per process, on the server only.
const CANDIDATE_PATHS = [
  path.resolve(process.cwd(), '../../.env'),
  path.resolve(process.cwd(), '.env'),
];

let isRootEnvLoaded = false;

function loadRootEnvOnce(): void {
  if (isRootEnvLoaded) {
    return;
  }
  isRootEnvLoaded = true;
  for (const candidate of CANDIDATE_PATHS) {
    if (!existsSync(candidate)) {
      continue;
    }
    try {
      process.loadEnvFile(candidate);
    } catch {
      // A malformed .env must not crash the proxy; the caller reports a missing value.
    }
    return;
  }
}

/** Reads a server-only env value, falling back to the monorepo-root .env file. */
export function readServerEnv(name: string): string | undefined {
  const fromProcess = process.env[name];
  if (fromProcess !== undefined && fromProcess.length > 0) {
    return fromProcess;
  }
  loadRootEnvOnce();
  const fromFile = process.env[name];
  return fromFile !== undefined && fromFile.length > 0 ? fromFile : undefined;
}
