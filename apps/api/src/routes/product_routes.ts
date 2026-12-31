import { Router } from 'express';
import { z } from 'zod';
import { sendError, sendSuccess } from '../lib/api_response';
import { skuSchema } from '../lib/schemas';
import { MAX_STOCK_QTY, type CatalogService } from '../services/catalog_service';
import {
  fetchProductsFromExternalApi,
  parseProductsCsv,
} from '../services/catalog_import_service';

const MAX_PRICE_USD = 99_999_999.99;

const productParamsSchema = z.object({
  sku: skuSchema,
});

const priceUsdSchema = z
  .number()
  .refine(Number.isFinite, 'price_usd must be a finite number.')
  .min(0)
  .max(MAX_PRICE_USD)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, {
    message: 'price_usd must have at most 2 decimal places.',
  });

const stockQtySchema = z.number().int().min(0).max(MAX_STOCK_QTY);

const imageUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .refine(
    (value) =>
      value.startsWith('/') || value.startsWith('http://') || value.startsWith('https://'),
    'image_url must be an absolute http(s) URL or a root-relative path.'
  );

const upsertProductBodySchema = z.object({
  sku: skuSchema,
  name: z.string().trim().min(1).max(200),
  specs: z.string().trim().min(1).max(500),
  price_usd: priceUsdSchema,
  stock_qty: stockQtySchema.optional(),
  delivery_note: z.string().trim().min(1).max(500),
  image_url: z
    .union([z.literal(''), imageUrlSchema, z.null()])
    .optional()
    .transform((value) => (value === '' || value === undefined ? null : value)),
});

const stockUpdateBodySchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('set'),
    stock_qty: stockQtySchema,
  }),
  z.object({
    mode: z.literal('adjust'),
    delta: z.number().int().min(-MAX_STOCK_QTY).max(MAX_STOCK_QTY),
  }),
]);

const importBodySchema = z.strictObject({
  url: z.string().trim().min(1, 'API URL is required.').max(1000),
  preview: z.boolean().default(false),
  auth_header_name: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]+$/, 'Invalid header name.')
    .max(64)
    .optional(),
  auth_token: z.string().trim().min(1).max(500).optional(),
  default_delivery_note: z.string().trim().min(1).max(200).optional(),
});

const importCsvBodySchema = z.strictObject({
  csv_text: z.string().min(1, 'CSV content is required.').max(2 * 1024 * 1024),
  preview: z.boolean().default(false),
  default_delivery_note: z.string().trim().min(1).max(200).optional(),
});

export function createProductRouter(catalogService: CatalogService): Router {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const items = await catalogService.listProducts();
      sendSuccess(res, items, { count: items.length });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', async (req, res, next) => {
    const parsedBody = upsertProductBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      sendError(res, 400, 'validation_error', 'Invalid product payload.', parsedBody.error.flatten());
      return;
    }

    try {
      const result = await catalogService.upsertProduct(parsedBody.data);
      sendSuccess(res, result.product, { created: result.created }, result.created ? 201 : 200);
    } catch (error) {
      next(error);
    }
  });

  router.post('/import', async (req, res, next) => {
    const parsedBody = importBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      sendError(
        res,
        400,
        'validation_error',
        'Invalid import payload.',
        parsedBody.error.flatten()
      );
      return;
    }

    const fetchOutcome = await fetchProductsFromExternalApi({
      url: parsedBody.data.url,
      ...(parsedBody.data.auth_header_name ? { authHeaderName: parsedBody.data.auth_header_name } : {}),
      ...(parsedBody.data.auth_token ? { authToken: parsedBody.data.auth_token } : {}),
      ...(parsedBody.data.default_delivery_note
        ? { defaultDeliveryNote: parsedBody.data.default_delivery_note }
        : {}),
    });

    if (fetchOutcome.status === 'failed') {
      const httpStatus =
        fetchOutcome.code === 'invalid_url' || fetchOutcome.code === 'blocked_host' ? 400 : 502;
      sendError(res, httpStatus, fetchOutcome.code, fetchOutcome.message);
      return;
    }

    if (parsedBody.data.preview) {
      sendSuccess(res, {
        preview: true,
        items: fetchOutcome.items,
        created_count: 0,
        updated_count: 0,
        skipped_count: fetchOutcome.skipped,
      });
      return;
    }

    try {
      let createdCount = 0;
      let updatedCount = 0;
      for (const item of fetchOutcome.items) {
        const result = await catalogService.upsertProduct(item);
        if (result.created) createdCount += 1;
        else updatedCount += 1;
      }

      sendSuccess(res, {
        preview: false,
        items: fetchOutcome.items,
        created_count: createdCount,
        updated_count: updatedCount,
        skipped_count: fetchOutcome.skipped,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/import-csv', async (req, res, next) => {
    const parsedBody = importCsvBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      sendError(
        res,
        400,
        'validation_error',
        'Invalid CSV import payload.',
        parsedBody.error.flatten()
      );
      return;
    }

    const parsedCsv = parseProductsCsv(
      parsedBody.data.csv_text,
      parsedBody.data.default_delivery_note
    );
    if (parsedCsv.status === 'failed') {
      sendError(res, 400, parsedCsv.code, parsedCsv.message);
      return;
    }

    if (parsedBody.data.preview) {
      sendSuccess(res, {
        preview: true,
        items: parsedCsv.items,
        created_count: 0,
        updated_count: 0,
        skipped_count: parsedCsv.skipped,
        ...(parsedCsv.detected_headers ? { detected_headers: parsedCsv.detected_headers } : {}),
        ...(parsedCsv.skip_reasons ? { skip_reasons: parsedCsv.skip_reasons } : {}),
      });
      return;
    }

    try {
      let createdCount = 0;
      let updatedCount = 0;
      for (const item of parsedCsv.items) {
        const result = await catalogService.upsertProduct(item);
        if (result.created) createdCount += 1;
        else updatedCount += 1;
      }

      sendSuccess(res, {
        preview: false,
        items: parsedCsv.items,
        created_count: createdCount,
        updated_count: updatedCount,
        skipped_count: parsedCsv.skipped,
        ...(parsedCsv.detected_headers ? { detected_headers: parsedCsv.detected_headers } : {}),
        ...(parsedCsv.skip_reasons ? { skip_reasons: parsedCsv.skip_reasons } : {}),
      });
    } catch (error) {
      next(error);
    }
  });

  const bulkDeleteBodySchema = z.strictObject({
    skus: z.array(skuSchema).min(1, 'Select at least one SKU.').max(500),
  });

  router.post('/bulk-delete', async (req, res, next) => {
    const parsedBody = bulkDeleteBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      sendError(
        res,
        400,
        'validation_error',
        'Invalid bulk delete payload.',
        parsedBody.error.flatten()
      );
      return;
    }

    try {
      const result = await catalogService.deleteProducts(parsedBody.data.skus);
      sendSuccess(res, result, {
        deleted_count: result.deleted_skus.length,
        blocked_count: result.blocked_skus.length,
      });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/:sku', async (req, res, next) => {
    const parsedParams = productParamsSchema.safeParse(req.params);
    if (!parsedParams.success) {
      sendError(res, 400, 'validation_error', 'Invalid product SKU.', parsedParams.error.flatten());
      return;
    }

    try {
      const result = await catalogService.deleteProducts([parsedParams.data.sku]);
      if (result.blocked_skus.length > 0) {
        sendError(
          res,
          409,
          'product_in_use',
          `Product ${parsedParams.data.sku} is referenced by existing orders or approval tickets and cannot be deleted.`
        );
        return;
      }
      if (result.deleted_skus.length === 0) {
        sendError(
          res,
          404,
          'product_not_found',
          `Product ${parsedParams.data.sku} was not found.`
        );
        return;
      }
      sendSuccess(res, { sku: parsedParams.data.sku, deleted: true });
    } catch (error) {
      next(error);
    }
  });

  router.get('/:sku', async (req, res, next) => {
    const parsedParams = productParamsSchema.safeParse(req.params);
    if (!parsedParams.success) {
      sendError(res, 400, 'validation_error', 'Invalid product SKU.', parsedParams.error.flatten());
      return;
    }

    try {
      const product = await catalogService.getProductBySku(parsedParams.data.sku);
      if (!product) {
        sendError(
          res,
          404,
          'product_not_found',
          `Product ${parsedParams.data.sku} was not found.`
        );
        return;
      }
      sendSuccess(res, product);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:sku/stock', async (req, res, next) => {
    const parsedParams = productParamsSchema.safeParse(req.params);
    if (!parsedParams.success) {
      sendError(res, 400, 'validation_error', 'Invalid product SKU.', parsedParams.error.flatten());
      return;
    }

    const parsedBody = stockUpdateBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      sendError(
        res,
        400,
        'validation_error',
        'Invalid stock update payload.',
        parsedBody.error.flatten()
      );
      return;
    }

    const { sku } = parsedParams.data;

    try {
      const result = await catalogService.updateStock(sku, parsedBody.data);
      switch (result.status) {
        case 'updated':
          sendSuccess(res, result.product);
          return;
        case 'not_found':
          sendError(res, 404, 'product_not_found', `Product ${sku} was not found.`);
          return;
        case 'insufficient_stock':
          sendError(
            res,
            409,
            'insufficient_stock',
            `Stock for ${sku} cannot be adjusted below zero.`,
            { sku, available_stock: result.available }
          );
          return;
        case 'stock_limit_exceeded':
          sendError(
            res,
            409,
            'stock_limit_exceeded',
            `Stock for ${sku} cannot exceed ${result.max}.`,
            { sku, max_stock_qty: result.max }
          );
          return;
      }
    } catch (error) {
      next(error);
    }
  });

  return router;
}
