import { Router } from 'express';
import { sendError, sendSuccess } from '../lib/api_response';

export function createHealthRouter(checkDatabase: () => Promise<void>): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    try {
      await checkDatabase();
      sendSuccess(res, { status: 'ok', database: 'up' });
    } catch {
      sendError(res, 503, 'database_unavailable', 'Database health check failed.');
    }
  });

  return router;
}
