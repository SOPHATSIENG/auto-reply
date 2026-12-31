import { Router } from 'express';
import { z } from 'zod';
import { sendError, sendSuccess } from '../lib/api_response';
import { resourceIdSchema } from '../lib/schemas';
import { MAX_STOCK_QTY } from '../services/catalog_service';
import { NOOP_REALTIME_EMITTER, type RealtimeEmitter } from '../services/realtime_service';
import { deliverTelegramThreadReply } from '../services/telegram_api';
import type { ApprovalOutcome, WorkflowService } from '../services/workflow_service';

const approvalParamsSchema = z.object({
  id: resourceIdSchema,
});

const imageDataUrlSchema = z
  .string()
  .trim()
  .max(7_000_000, 'Image is too large (max 5 MB).')
  .regex(
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/,
    'Image must be a PNG, JPEG, or WebP data URL.'
  );

const approveBodySchema = z.strictObject({
  edited_reply: z
    .string()
    .trim()
    .min(1, 'edited_reply is required.')
    .max(2000, 'edited_reply is too long.'),
  stock_override: z.number().int().min(0).max(MAX_STOCK_QTY),
  image_data_url: imageDataUrlSchema.optional(),
});

async function sendApprovalOutcome(
  res: Parameters<typeof sendSuccess>[0],
  ticketId: string,
  outcome: ApprovalOutcome,
  options: {
    workflowService: WorkflowService;
    telegramBotToken?: string;
    paymentQrImagePath?: string;
    usePaymentQr?: boolean;
    attachedImageDataUrl?: string;
    realtime: RealtimeEmitter;
  }
): Promise<void> {
  if (outcome.status === 'not_found') {
    sendError(res, 404, 'approval_not_found', `Approval ticket ${ticketId} was not found.`);
    return;
  }
  if (outcome.status === 'already_resolved') {
    sendError(
      res,
      409,
      'approval_already_resolved',
      `Approval ticket ${ticketId} has already been resolved.`
    );
    return;
  }
  options.realtime.emitApprovalUpdated(outcome.approval);
  if (outcome.thread) {
    options.realtime.emitThreadUpdated(outcome.thread);
  }
  const isPaymentQrApproval =
    Boolean(options.usePaymentQr) && outcome.previous_badge_text === 'ABA / KHQR';
  const replyImageUrl =
    options.attachedImageDataUrl ??
    (isPaymentQrApproval
      ? (options.paymentQrImagePath ?? null)
      : (outcome.product?.image_url ?? null));
  const deliveryMeta =
    outcome.thread && outcome.thread.channel === 'Telegram'
      ? await deliverTelegramThreadReply({
          botToken: options.telegramBotToken,
          channel: outcome.thread.channel,
          threadId: outcome.thread.id,
          text: outcome.approval.draft_reply,
          imageUrl: replyImageUrl,
          resolveChatId: options.workflowService.getTelegramChatId,
        })
      : undefined;
  sendSuccess(
    res,
    {
      approval: outcome.approval,
      thread: outcome.thread,
      product: outcome.product,
    },
    deliveryMeta
  );
}

export function createApprovalRouter(
  workflowService: WorkflowService,
  options: {
    telegramBotToken?: string;
    paymentQrImagePath?: string;
    realtime?: RealtimeEmitter;
  } = {}
): Router {
  const router = Router();
  const realtime = options.realtime ?? NOOP_REALTIME_EMITTER;

  router.get('/', async (_req, res, next) => {
    try {
      const approvals = await workflowService.listApprovals();
      sendSuccess(res, approvals, { count: approvals.length });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/approve', async (req, res, next) => {
    const parsedParams = approvalParamsSchema.safeParse(req.params);
    if (!parsedParams.success) {
      sendError(
        res,
        400,
        'validation_error',
        'Invalid approval ticket id.',
        parsedParams.error.flatten()
      );
      return;
    }
    const parsedBody = approveBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      sendError(
        res,
        400,
        'validation_error',
        'Invalid approval payload.',
        parsedBody.error.flatten()
      );
      return;
    }

    try {
      const outcome = await workflowService.approveTicket(parsedParams.data.id, parsedBody.data);
      await sendApprovalOutcome(res, parsedParams.data.id, outcome, {
        workflowService,
        realtime,
        usePaymentQr: true,
        ...(parsedBody.data.image_data_url
          ? { attachedImageDataUrl: parsedBody.data.image_data_url }
          : {}),
        ...(options.telegramBotToken ? { telegramBotToken: options.telegramBotToken } : {}),
        ...(options.paymentQrImagePath ? { paymentQrImagePath: options.paymentQrImagePath } : {}),
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/oos', async (req, res, next) => {
    const parsedParams = approvalParamsSchema.safeParse(req.params);
    if (!parsedParams.success) {
      sendError(
        res,
        400,
        'validation_error',
        'Invalid approval ticket id.',
        parsedParams.error.flatten()
      );
      return;
    }

    try {
      const outcome = await workflowService.markTicketOutOfStock(parsedParams.data.id);
      await sendApprovalOutcome(res, parsedParams.data.id, outcome, {
        workflowService,
        realtime,
        ...(options.telegramBotToken ? { telegramBotToken: options.telegramBotToken } : {}),
        ...(options.paymentQrImagePath ? { paymentQrImagePath: options.paymentQrImagePath } : {}),
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
