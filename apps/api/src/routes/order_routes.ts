import { Router } from 'express';
import { z } from 'zod';
import { sendError, sendSuccess } from '../lib/api_response';
import { resourceIdSchema } from '../lib/schemas';
import type { OrderOutcome, WorkflowService } from '../services/workflow_service';

const orderParamsSchema = z.object({
  id: resourceIdSchema,
});

function sendOrderOutcome(
  res: Parameters<typeof sendSuccess>[0],
  orderId: string,
  outcome: OrderOutcome
): void {
  if (outcome.status === 'not_found') {
    sendError(res, 404, 'order_not_found', `Order ${orderId} was not found.`);
    return;
  }
  if (outcome.status === 'already_dispatched') {
    sendError(
      res,
      409,
      'order_already_dispatched',
      `Order ${orderId} has already been dispatched.`
    );
    return;
  }
  sendSuccess(res, {
    order: outcome.order,
    product: outcome.product,
    changed: outcome.changed,
  });
}

export function createOrderRouter(workflowService: WorkflowService): Router {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const orders = await workflowService.listOrders();
      sendSuccess(res, orders, { count: orders.length });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/confirm', async (req, res, next) => {
    const parsedParams = orderParamsSchema.safeParse(req.params);
    if (!parsedParams.success) {
      sendError(res, 400, 'validation_error', 'Invalid order id.', parsedParams.error.flatten());
      return;
    }

    try {
      const outcome = await workflowService.confirmOrder(parsedParams.data.id);
      sendOrderOutcome(res, parsedParams.data.id, outcome);
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/dispatch', async (req, res, next) => {
    const parsedParams = orderParamsSchema.safeParse(req.params);
    if (!parsedParams.success) {
      sendError(res, 400, 'validation_error', 'Invalid order id.', parsedParams.error.flatten());
      return;
    }

    try {
      const outcome = await workflowService.dispatchOrder(parsedParams.data.id);
      sendOrderOutcome(res, parsedParams.data.id, outcome);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
