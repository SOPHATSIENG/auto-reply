import { Router } from 'express';
import { sendError, sendSuccess } from '../lib/api_response';
import { updateConfigurationBodySchema } from '../lib/configuration_schemas';
import type { ConfigurationService } from '../services/configuration_service';

export function createConfigurationRouter(configurationService: ConfigurationService): Router {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const configuration = await configurationService.getConfiguration();
      if (!configuration) {
        sendError(
          res,
          404,
          'configuration_not_found',
          'Reply templates or shop settings are not configured.'
        );
        return;
      }
      sendSuccess(res, configuration);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/', async (req, res, next) => {
    const parsedBody = updateConfigurationBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      sendError(
        res,
        400,
        'validation_error',
        'Invalid configuration payload.',
        parsedBody.error.flatten()
      );
      return;
    }

    try {
      const result = await configurationService.updateConfiguration(parsedBody.data);
      if (result.status === 'not_found') {
        if (result.resource === 'channels') {
          sendError(res, 404, 'channels_not_found', 'One or more channel settings are not configured.');
          return;
        }
        sendError(res, 404, 'settings_not_found', 'Shop settings are not configured.');
        return;
      }
      sendSuccess(res, result.configuration);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
