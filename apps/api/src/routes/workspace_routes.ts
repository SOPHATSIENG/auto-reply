import { Router } from 'express';
import { sendSuccess } from '../lib/api_response';
import type { WorkflowService } from '../services/workflow_service';

export function createWorkspaceRouter(workflowService: WorkflowService): Router {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const workspace = await workflowService.getWorkspace();
      sendSuccess(res, workspace);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
