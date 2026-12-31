import { createHash, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { sendError, sendSuccess } from '../lib/api_response';
import { NOOP_REALTIME_EMITTER, type RealtimeEmitter } from '../services/realtime_service';
import {
  processTelegramUpdate,
  telegramUpdateSchema,
} from '../services/telegram_update_service';
import type { TranscriptionConfig } from '../services/transcription_service';
import type { WorkflowService } from '../services/workflow_service';

const simulateBodySchema = z.strictObject({
  customer: z.string().trim().min(1, 'customer is required.').max(80, 'customer is too long.'),
  channel: z.enum(['Messenger', 'Instagram', 'Telegram']),
  input_type: z.enum(['Text', 'Voice 0:09', 'Photo', 'Voice + Photo']),
  message: z.string().trim().min(1, 'message is required.').max(2000, 'message is too long.'),
  external_message_id: z.string().trim().min(1).max(128).optional(),
});

// Real platform webhooks that still have no ingestion path. Telegram is implemented below.
const UNIMPLEMENTED_PLATFORM_WEBHOOKS = new Set(['messenger', 'instagram']);

const webhookChannelParamsSchema = z.object({
  channel: z.string().trim().min(1).max(64),
});

export interface TelegramWebhookConfig {
  botToken?: string;
  webhookSecret?: string;
  // Speech-to-text settings. Without a provider key, voice notes are acknowledged but not read.
  transcription?: TranscriptionConfig;
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

function isMatchingSecret(provided: string, expected: string): boolean {
  return timingSafeEqual(digest(provided), digest(expected));
}

export function createWebhookRouter(
  workflowService: WorkflowService,
  telegram: TelegramWebhookConfig = {},
  realtime: RealtimeEmitter = NOOP_REALTIME_EMITTER
): Router {
  const router = Router();

  router.post('/simulate', async (req, res, next) => {
    const parsedBody = simulateBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      sendError(
        res,
        400,
        'validation_error',
        'Invalid webhook simulation payload.',
        parsedBody.error.flatten()
      );
      return;
    }

    try {
      const outcome = await workflowService.simulateWebhook(parsedBody.data);
      if (outcome.status === 'duplicate_unresolved') {
        sendError(
          res,
          409,
          'duplicate_unresolved',
          'This message id was already received but the original thread could not be located.'
        );
        return;
      }
      if (outcome.status === 'duplicate') {
        sendSuccess(res, outcome.result, { deduplicated: true });
        return;
      }
      realtime.emitThreadUpdated(outcome.result.thread);
      if (outcome.result.approval) {
        realtime.emitApprovalUpdated(outcome.result.approval);
      }
      sendSuccess(res, outcome.result, { deduplicated: false });
    } catch (error) {
      next(error);
    }
  });

  // Real Telegram ingestion. The shared X-API-Key is not used here: the request is authenticated
  // by the secret Telegram echoes in X-Telegram-Bot-Api-Secret-Token (set via setWebhook).
  router.post('/telegram', async (req, res, next) => {
    if (!telegram.botToken || !telegram.webhookSecret) {
      sendError(
        res,
        503,
        'telegram_not_configured',
        'Set TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET to accept real Telegram updates.'
      );
      return;
    }

    const providedSecret = req.get('x-telegram-bot-api-secret-token');
    if (!providedSecret || !isMatchingSecret(providedSecret, telegram.webhookSecret)) {
      sendError(
        res,
        401,
        'invalid_webhook_secret',
        'The X-Telegram-Bot-Api-Secret-Token header is missing or does not match.'
      );
      return;
    }

    const parsedUpdate = telegramUpdateSchema.safeParse(req.body);
    if (!parsedUpdate.success) {
      sendError(
        res,
        400,
        'validation_error',
        'Invalid Telegram update payload.',
        parsedUpdate.error.flatten()
      );
      return;
    }

    try {
      const outcome = await processTelegramUpdate({
        update: parsedUpdate.data,
        botToken: telegram.botToken,
        workflowService,
        ...(telegram.transcription ? { transcription: telegram.transcription } : {}),
        realtime,
      });

      if (outcome.kind === 'error') {
        sendError(res, outcome.status, outcome.code, outcome.message);
        return;
      }

      sendSuccess(res, outcome.data, outcome.meta);
    } catch (error) {
      next(error);
    }
  });

  // Messenger/Instagram need signature verification and live credentials; never accept them
  // silently.
  router.post('/:channel', (req, res, next) => {
    const parsed = webhookChannelParamsSchema.safeParse(req.params);
    if (!parsed.success) {
      next();
      return;
    }
    if (!UNIMPLEMENTED_PLATFORM_WEBHOOKS.has(parsed.data.channel.toLowerCase())) {
      next();
      return;
    }
    sendError(
      res,
      501,
      'webhook_not_implemented',
      `Real ${parsed.data.channel} webhook ingestion is not implemented. Signature verification is required; use POST /webhooks/simulate for local testing.`
    );
  });

  return router;
}
