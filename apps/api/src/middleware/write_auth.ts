import { createHash, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { sendError } from '../lib/api_response';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// Platform webhooks authenticate with their own signature (Telegram: X-Telegram-Bot-Api-Secret-Token),
// so they cannot send the shared X-API-Key. The route itself must verify the signature.
const SIGNATURE_AUTHENTICATED_PATHS = new Set(['/webhooks/telegram']);

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

// Local-dev write protection: every mutating request must present the shared API_WRITE_TOKEN.
// Hashing both sides keeps the comparison constant-time regardless of input length.
export function createWriteAuthMiddleware(writeToken: string): RequestHandler {
  const expectedDigest = digest(writeToken);
  return (req, res, next) => {
    if (SAFE_METHODS.has(req.method)) {
      next();
      return;
    }

    if (SIGNATURE_AUTHENTICATED_PATHS.has(req.path.toLowerCase())) {
      next();
      return;
    }

    const providedToken = req.get('x-api-key');
    if (!providedToken || !timingSafeEqual(digest(providedToken), expectedDigest)) {
      sendError(res, 401, 'unauthorized', 'Write requests require a valid X-API-Key header.');
      return;
    }

    next();
  };
}
