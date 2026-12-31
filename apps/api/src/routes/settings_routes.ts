import { Router } from 'express';
import { sendError, sendSuccess } from '../lib/api_response';
import { updateSettingsBodySchema } from '../lib/configuration_schemas';
import type { ConfigurationService } from '../services/configuration_service';

export function createSettingsRouter(configurationService: ConfigurationService): Router {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const settings = await configurationService.getSettings();
      if (!settings) {
        sendError(res, 404, 'settings_not_found', 'Shop settings are not configured.');
        return;
      }
      sendSuccess(res, settings);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/', async (req, res, next) => {
    const parsedBody = updateSettingsBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      sendError(
        res,
        400,
        'validation_error',
        'Invalid shop settings payload.',
        parsedBody.error.flatten()
      );
      return;
    }

    try {
      const result = await configurationService.updateSettings(parsedBody.data);
      if (result.status === 'not_found') {
        sendError(res, 404, 'settings_not_found', 'Shop settings are not configured.');
        return;
      }
      sendSuccess(res, result.settings);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
