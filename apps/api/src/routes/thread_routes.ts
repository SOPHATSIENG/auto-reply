import { Router } from 'express';
import { z } from 'zod';
import { sendError, sendSuccess } from '../lib/api_response';
import { resourceIdSchema } from '../lib/schemas';
import { NOOP_REALTIME_EMITTER, type RealtimeEmitter } from '../services/realtime_service';
import { deliverTelegramThreadReply } from '../services/telegram_api';
import type { WorkflowService } from '../services/workflow_service';

const threadParamsSchema = z.object({
  id: resourceIdSchema,
});

const sendMessageBodySchema = z.strictObject({
  text: z.string().trim().min(1, 'Message text is required.').max(2000, 'Message is too long.'),
});

export function createThreadRouter(
  workflowService: WorkflowService,
  options: { telegramBotToken?: string; realtime?: RealtimeEmitter } = {}
): Router {
  const router = Router();
  const realtime = options.realtime ?? NOOP_REALTIME_EMITTER;

  router.get('/', async (_req, res, next) => {
    try {
      const threads = await workflowService.listThreads();
      sendSuccess(res, threads, { count: threads.length });
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', async (req, res, next) => {
    const parsedParams = threadParamsSchema.safeParse(req.params);
    if (!parsedParams.success) {
      sendError(res, 400, 'validation_error', 'Invalid thread id.', parsedParams.error.flatten());
      return;
    }

    try {
      const thread = await workflowService.getThread(parsedParams.data.id);
      if (!thread) {
        sendError(
          res,
          404,
          'thread_not_found',
          `Thread ${parsedParams.data.id} was not found.`
        );
        return;
      }
      sendSuccess(res, thread);
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/messages', async (req, res, next) => {
    const parsedParams = threadParamsSchema.safeParse(req.params);
    if (!parsedParams.success) {
      sendError(res, 400, 'validation_error', 'Invalid thread id.', parsedParams.error.flatten());
      return;
    }
    const parsedBody = sendMessageBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      sendError(
        res,
        400,
        'validation_error',
        'Invalid manual reply payload.',
        parsedBody.error.flatten()
      );
      return;
    }

    try {
      const result = await workflowService.sendManualReply(
        parsedParams.data.id,
        parsedBody.data.text
      );
      if (result.status === 'not_found') {
        sendError(
          res,
          404,
          'thread_not_found',
          `Thread ${parsedParams.data.id} was not found.`
        );
        return;
      }
      realtime.emitThreadUpdated(result.thread);
      const deliveryMeta =
        result.thread.channel === 'Telegram'
          ? await deliverTelegramThreadReply({
              botToken: options.telegramBotToken,
              channel: result.thread.channel,
              threadId: result.thread.id,
              text: parsedBody.data.text,
              resolveChatId: workflowService.getTelegramChatId,
            })
          : undefined;
      sendSuccess(res, { thread: result.thread }, deliveryMeta);
    } catch (error) {
      next(error);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    const parsedParams = threadParamsSchema.safeParse(req.params);
    if (!parsedParams.success) {
      sendError(res, 400, 'validation_error', 'Invalid thread id.', parsedParams.error.flatten());
      return;
    }

    try {
      const deleted = await workflowService.deleteThread(parsedParams.data.id);
      if (!deleted) {
        sendError(
          res,
          404,
          'thread_not_found',
          `Thread ${parsedParams.data.id} was not found.`
        );
        return;
      }
      realtime.emitThreadDeleted(parsedParams.data.id);
      sendSuccess(res, { id: parsedParams.data.id, deleted: true });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
