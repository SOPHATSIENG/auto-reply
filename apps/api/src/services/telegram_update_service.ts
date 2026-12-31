import { z } from 'zod';
import {
  downloadTelegramFile,
  sendTelegramMessage,
  sendTelegramPhoto,
} from './telegram_api';
import {
  isTranscriptionConfigured,
  transcribeAudio,
  type TranscriptionConfig,
} from './transcription_service';
import {
  isKhmerMessage,
  type SimulateWebhookInput,
  type SimulationMatchOverride,
  type WorkflowService,
} from './workflow_service';
import { NOOP_REALTIME_EMITTER, type RealtimeEmitter } from './realtime_service';

// Only the fields the reply pipeline needs are validated; other Telegram fields are ignored.
const telegramVoiceSchema = z.object({
  file_id: z.string().min(1).max(256),
  duration: z.number().int().min(0).max(3600).optional(),
  mime_type: z.string().max(64).optional(),
});

export const telegramUpdateSchema = z.object({
  update_id: z.number().int(),
  message: z
    .object({
      message_id: z.number().int(),
      date: z.number().int().optional(),
      chat: z.object({ id: z.union([z.number(), z.string()]) }),
      from: z
        .object({
          first_name: z.string().max(120).optional(),
          last_name: z.string().max(120).optional(),
          is_bot: z.boolean().optional(),
        })
        .optional(),
      text: z.string().max(4096).optional(),
      voice: telegramVoiceSchema.optional(),
      audio: telegramVoiceSchema.optional(),
    })
    .optional(),
});

export type TelegramUpdate = z.infer<typeof telegramUpdateSchema>;

export type TelegramUpdateOutcome =
  | {
      kind: 'ok';
      data: Record<string, unknown>;
      meta?: Record<string, unknown>;
    }
  | {
      kind: 'error';
      status: 409;
      code: 'duplicate_unresolved';
      message: string;
    };

export type PrefetchedVoiceResult =
  | {
      status: 'ok';
      text: string;
      voiceDuration: string;
      inputType: SimulateWebhookInput['input_type'];
      matchOverride?: SimulationMatchOverride;
    }
  | {
      status: 'ignored';
      outcome: TelegramUpdateOutcome;
    };

export interface ProcessTelegramUpdateOptions {
  update: TelegramUpdate;
  botToken: string;
  workflowService: WorkflowService;
  transcription?: TranscriptionConfig;
  realtime?: RealtimeEmitter;
  prefetchedVoice?: Promise<PrefetchedVoiceResult> | PrefetchedVoiceResult;
}

function formatVoiceDuration(seconds: number | undefined): string {
  const total = Math.max(0, Math.round(seconds ?? 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function displayName(message: TelegramUpdate['message']): string {
  const full = [message?.from?.first_name, message?.from?.last_name]
    .filter((part): part is string => typeof part === 'string' && part.length > 0)
    .join(' ')
    .trim();
  return full.length > 0 ? full.slice(0, 80) : 'Telegram user';
}

/**
 * Downloads and transcribes a Telegram voice/audio message ahead of serialized chat processing
 * so a burst of voice notes runs transcription concurrently instead of one-by-one.
 */
export async function prefetchTelegramVoice(options: {
  update: TelegramUpdate;
  botToken: string;
  transcription?: TranscriptionConfig;
}): Promise<PrefetchedVoiceResult | null> {
  const message = options.update.message;
  if (!message) return null;
  if ((message.text?.trim() ?? '').length > 0) return null;
  const voice = message.voice ?? message.audio;
  if (!voice) return null;

  if (!isTranscriptionConfigured(options.transcription)) {
    return {
      status: 'ignored',
      outcome: {
        kind: 'ok',
        data: {
          status: 'ignored',
          reason: 'transcription_not_configured',
          hint: 'Set GEMINI_API_KEY (or OPENAI_API_KEY) to read voice messages.',
        },
      },
    };
  }

  const file = await downloadTelegramFile(options.botToken, voice.file_id);
  if (file.status === 'failed') {
    console.warn(`[telegram] Voice download failed: ${file.reason}`);
    return {
      status: 'ignored',
      outcome: {
        kind: 'ok',
        data: { status: 'ignored', reason: 'voice_download_failed', detail: file.reason },
      },
    };
  }

  const transcribed = await transcribeAudio(options.transcription ?? {}, {
    bytes: file.bytes,
    mimeType: voice.mime_type ?? 'audio/ogg',
  });

  if (transcribed.status !== 'ok') {
    console.warn(
      `[telegram] Voice transcription skipped: ${transcribed.status}${
        transcribed.status === 'failed' ? ` (${transcribed.reason})` : ''
      }`
    );
    return {
      status: 'ignored',
      outcome: {
        kind: 'ok',
        data: {
          status: 'ignored',
          reason:
            transcribed.status === 'not_configured'
              ? 'transcription_not_configured'
              : 'voice_transcription_failed',
          ...(transcribed.status === 'failed' ? { detail: transcribed.reason } : {}),
        },
      },
    };
  }

  const text = transcribed.text.slice(0, 2000);
  const voiceDuration = formatVoiceDuration(voice.duration);
  if (text.length === 0) {
    console.warn('[telegram] Voice transcript was empty; ignored.');
    // Silence or music only: nothing to answer, and the customer must not get a wrong quote.
    return {
      status: 'ignored',
      outcome: { kind: 'ok', data: { status: 'ignored', reason: 'empty_transcript' } },
    };
  }

  return {
    status: 'ok',
    text,
    voiceDuration,
    inputType: `Voice ${voiceDuration}`,
  };
}

/**
 * Shared ingestion pipeline used by both POST /webhooks/telegram and long polling.
 * Deduplicates by tg:<chat_id>:<message_id>, persists the thread, and delivers replies via Bot API.
 */
export async function processTelegramUpdate(
  options: ProcessTelegramUpdateOptions
): Promise<TelegramUpdateOutcome> {
  const { update, botToken, workflowService, transcription } = options;
  const realtime = options.realtime ?? NOOP_REALTIME_EMITTER;

  const message = update.message;
  if (!message) {
    return { kind: 'ok', data: { status: 'ignored', reason: 'unsupported_update' } };
  }

  let text = message.text?.trim() ?? '';
  const voice = message.voice ?? message.audio;
  let inputType: SimulateWebhookInput['input_type'] = 'Text';
  let voiceDuration: string | undefined;
  let matchOverride: SimulationMatchOverride | undefined;

  if (text.length === 0 && voice) {
    const resolvedVoice = options.prefetchedVoice
      ? await options.prefetchedVoice
      : await prefetchTelegramVoice({
          update,
          botToken,
          ...(transcription ? { transcription } : {}),
        });
    if (!resolvedVoice) {
      return { kind: 'ok', data: { status: 'ignored', reason: 'unsupported_update' } };
    }
    if (resolvedVoice.status === 'ignored') {
      return resolvedVoice.outcome;
    }
    text = resolvedVoice.text;
    voiceDuration = resolvedVoice.voiceDuration;
    inputType = resolvedVoice.inputType;
    matchOverride = resolvedVoice.matchOverride;
  }

  if (text.length === 0) {
    // Non-text updates (photo, sticker…) are acknowledged so Telegram stops retrying.
    return { kind: 'ok', data: { status: 'ignored', reason: 'unsupported_update' } };
  }

  if (/^\/start(?:\s|$)/i.test(text)) {
    const welcomeText =
      'សួស្តីបង! សូមស្វាគមន៍មកកាន់ហាងយើងខ្ញុំ។ បងអាចសួររកទំនិញ តម្លៃ ស្តុក ឬសុំមើលរូបភាពបានគ្រប់ពេល!\nHi! Welcome to our shop. Ask me about any product, price, stock, or photos anytime.';
    const welcomeSend = await sendTelegramMessage(botToken, message.chat.id, welcomeText);
    return {
      kind: 'ok',
      data: { status: 'replied', reply_text: welcomeText },
      meta: { deduplicated: false, reply_sent: welcomeSend.status === 'sent' },
    };
  }

  const outcome = await workflowService.simulateWebhook({
    customer: displayName(message),
    channel: 'Telegram',
    input_type: inputType,
    message: text,
    ...(voiceDuration ? { voice_duration: voiceDuration } : {}),
    ...(matchOverride ? { match_override: matchOverride } : {}),
    external_message_id: `tg:${message.chat.id}:${message.message_id}`,
    external_thread_id: `tg:${message.chat.id}`,
  });

  if (outcome.status === 'duplicate_unresolved') {
    return {
      kind: 'error',
      status: 409,
      code: 'duplicate_unresolved',
      message: 'This Telegram message was already received but its thread could not be located.',
    };
  }

  if (outcome.status === 'duplicate') {
    return {
      kind: 'ok',
      data: { status: 'duplicate', thread_id: outcome.result.thread_id },
      meta: { deduplicated: true, reply_sent: false },
    };
  }

  const result = outcome.result;
  // Push to live dashboards before awaiting the outbound Telegram API call so operators see
  // incoming messages immediately.
  realtime.emitThreadUpdated(result.thread);
  if (result.approval) {
    realtime.emitApprovalUpdated(result.approval);
  }
  if (outcome.ownerAlert && /^-?\d+$/.test(outcome.ownerAlert.ownerTelegramId.trim())) {
    const alert = outcome.ownerAlert;
    const priceText = alert.priceUsd > 0 ? ` ($${alert.priceUsd.toFixed(2)})` : '';
    // Best-effort admin alert without customer phone/address PII or blocking customer reply.
    void sendTelegramMessage(
      botToken,
      alert.ownerTelegramId.trim(),
      `ABA/KHQR approval needed · Ticket #${alert.ticketId}\nCustomer: ${alert.customer}\nItem: ${alert.productLabel}${priceText}\nOpen Owner Approvals (/approvals) to review and send the payment QR.`
    );
  }
  const isEscalated = result.routed_to !== 'auto-reply';
  const productImageUrl = outcome.productImageUrl;

  let photoSent = false;
  let sendResult: Awaited<ReturnType<typeof sendTelegramMessage>>;
  if (productImageUrl) {
    const photoResult = await sendTelegramPhoto({
      botToken,
      chatId: message.chat.id,
      caption: result.reply_text,
      imageUrl: productImageUrl,
    });
    if (photoResult.status === 'sent') {
      photoSent = true;
      sendResult = photoResult;
    } else {
      const photoFailure = isKhmerMessage(text)
        ? 'សុំទោសបង ខ្ញុំមិនអាចផ្ញើរូបភាពបានទេនៅពេលនេះ។'
        : 'Sorry, I couldn’t send the photo right now.';
      sendResult = await sendTelegramMessage(
        botToken,
        message.chat.id,
        `${result.reply_text}\n${photoFailure}`
      );
    }
  } else {
    sendResult = await sendTelegramMessage(botToken, message.chat.id, result.reply_text);
  }

  if (sendResult.status === 'failed') {
    return {
      kind: 'ok',
      data: {
        status: isEscalated ? 'escalated' : 'reply_failed',
        thread_id: result.thread_id,
        reply_text: result.reply_text,
      },
      meta: {
        deduplicated: false,
        reply_sent: false,
        photo_sent: false,
        reply_error: sendResult.reason,
      },
    };
  }

  return {
    kind: 'ok',
    data: {
      status: isEscalated ? 'escalated' : 'replied',
      thread_id: result.thread_id,
      reply_text: result.reply_text,
      telegram_message_id: sendResult.messageId,
    },
    meta: {
      deduplicated: false,
      reply_sent: true,
      ...(productImageUrl ? { photo_sent: photoSent } : {}),
    },
  };
}
