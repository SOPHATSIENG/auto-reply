import { Router } from 'express';
import { sendError, sendSuccess } from '../lib/api_response';
import { updateTemplatesBodySchema } from '../lib/configuration_schemas';
import type { ConfigurationService } from '../services/configuration_service';

export { hasOnlySupportedTemplateVariables } from '../lib/configuration_schemas';

export function createTemplateRouter(configurationService: ConfigurationService): Router {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const templates = await configurationService.getTemplates();
      if (!templates) {
        sendError(res, 404, 'templates_not_found', 'Reply templates are not configured.');
        return;
      }
      sendSuccess(res, templates);
    } catch (error) {
      next(error);
    }
  });

  router.put('/', async (req, res, next) => {
    const parsedBody = updateTemplatesBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      sendError(
        res,
        400,
        'validation_error',
        'Invalid reply templates payload.',
        parsedBody.error.flatten()
      );
      return;
    }

    try {
      const templates = await configurationService.updateTemplates(parsedBody.data);
      sendSuccess(res, templates);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
