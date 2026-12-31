import { Router } from 'express';
import { z } from 'zod';
import { sendError, sendSuccess } from '../lib/api_response';
import { skuSchema } from '../lib/schemas';
import {
  parseSynonymPhrase,
  type ConfigurationService,
} from '../services/configuration_service';

const MAX_PHRASE_LENGTH = 500;
const MAX_SYNONYM_TERM_LENGTH = 200;

const createSynonymBodySchema = z.strictObject({
  phrase: z
    .string()
    .trim()
    .min(1, 'phrase is required.')
    .max(MAX_PHRASE_LENGTH)
    .refine((value) => {
      const { phrases } = parseSynonymPhrase(value);
      return (
        phrases.length > 0 && phrases.every((phrase) => phrase.length <= MAX_SYNONYM_TERM_LENGTH)
      );
    }, `phrase must contain at least one term of ${MAX_SYNONYM_TERM_LENGTH} characters or fewer.`),
  sku: skuSchema,
});

const synonymParamsSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, 'Invalid synonym id.'),
});

export function createSynonymRouter(configurationService: ConfigurationService): Router {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const items = await configurationService.listSynonyms();
      sendSuccess(res, items, { count: items.length });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', async (req, res, next) => {
    const parsedBody = createSynonymBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      sendError(
        res,
        400,
        'validation_error',
        'Invalid synonym payload.',
        parsedBody.error.flatten()
      );
      return;
    }

    try {
      const result = await configurationService.createSynonym(parsedBody.data);
      if (result.status === 'product_not_found') {
        sendError(
          res,
          404,
          'product_not_found',
          `Product ${parsedBody.data.sku.toUpperCase()} was not found.`
        );
        return;
      }
      sendSuccess(res, result.synonym, {}, 201);
    } catch (error) {
      next(error);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    const parsedParams = synonymParamsSchema.safeParse(req.params);
    if (!parsedParams.success) {
      sendError(res, 400, 'validation_error', 'Invalid synonym id.', parsedParams.error.flatten());
      return;
    }

    try {
      const result = await configurationService.deleteSynonym(parsedParams.data.id);
      if (result.status === 'not_found') {
        sendError(
          res,
          404,
          'synonym_not_found',
          `Synonym ${parsedParams.data.id} was not found.`
        );
        return;
      }
      sendSuccess(res, result.synonym);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
