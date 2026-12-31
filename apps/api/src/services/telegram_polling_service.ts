import {
  analyzeAudioMessageWithAi,
  isAiMatcherConfigured,
  type AiMatcherConfig,
  type RecentConversationMessage,
} from './ai_matcher_service';
import type { CatalogProduct } from './catalog_service';
import type { SynonymDto } from './configuration_service';
import {
  deleteTelegramWebhook,
  downloadTelegramFile,
  fetchTelegramUpdates,
  sendTelegramChatAction,
  type TelegramFileResult,
} from './telegram_api';
import { NOOP_REALTIME_EMITTER, type RealtimeEmitter } from './realtime_service';
import {
  prefetchTelegramVoice,
  processTelegramUpdate,
  telegramUpdateSchema,
  type PrefetchedVoiceResult,
  type TelegramUpdate,
} from './telegram_update_service';
import { transcribeAudio, type TranscriptionConfig } from './transcription_service';
import type { WorkflowService } from './workflow_service';

const DEFAULT_POLL_TIMEOUT_SECONDS = 25;
const ERROR_RETRY_DELAY_MS = 1_000;
const CONFLICT_RETRY_DELAY_MS = 5_000;

export interface TelegramMatchContext {
  products: CatalogProduct[];
  synonyms: SynonymDto[];
  recentMessages: RecentConversationMessage[];
}

export interface TelegramPollingOptions {
  botToken: string;
  workflowService: WorkflowService;
  transcription?: TranscriptionConfig;
  audioMatcher?: AiMatcherConfig;
  loadMatchContext?: (chatId: string | number) => Promise<TelegramMatchContext>;
  realtime?: RealtimeEmitter;
  pollTimeoutSeconds?: number;
  retryDelayMs?: number;
  conflictRetryDelayMs?: number;
}

export interface TelegramPollingRunner {
  start: () => void;
  stop: () => Promise<void>;
}

function formatVoiceDuration(seconds: number | undefined): string {
  const total = Math.max(0, Math.round(seconds ?? 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function readUpdateId(raw: unknown): number | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const candidate = (raw as { update_id?: unknown }).update_id;
  return typeof candidate === 'number' && Number.isInteger(candidate) ? candidate : null;
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted || ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function shouldShowTyping(update: TelegramUpdate): boolean {
  const message = update.message;
  if (!message) return false;
  return Boolean(message.text?.trim() || message.voice || message.audio);
}

/**
 * Long-polls Telegram Bot API (getUpdates) so local dev works without ngrok or a public HTTPS URL.
 * Dispatches immediately without blocking getUpdates: different chats run in parallel, voice files
 * download concurrently, and replies stay strictly ordered per chat.
 */
export function createTelegramPollingRunner(
  options: TelegramPollingOptions
): TelegramPollingRunner {
  const { botToken, workflowService, transcription, audioMatcher, loadMatchContext } = options;
  const realtime = options.realtime ?? NOOP_REALTIME_EMITTER;
  const pollTimeoutSeconds = options.pollTimeoutSeconds ?? DEFAULT_POLL_TIMEOUT_SECONDS;
  const retryDelayMs = options.retryDelayMs ?? ERROR_RETRY_DELAY_MS;
  const conflictRetryDelayMs = options.conflictRetryDelayMs ?? CONFLICT_RETRY_DELAY_MS;
  const useSinglePassAudio = Boolean(
    isAiMatcherConfigured(audioMatcher) && loadMatchContext && transcription?.provider !== 'openai'
  );

  const abortController = new AbortController();
  const chatQueues = new Map<string, Promise<void>>();
  const activeTasks = new Set<Promise<void>>();
  let stopped = false;
  let loopPromise: Promise<void> | null = null;

  async function resolveSinglePassVoice(
    update: TelegramUpdate,
    filePromise: Promise<TelegramFileResult>
  ): Promise<PrefetchedVoiceResult | null> {
    const message = update.message;
    const voice = message?.voice ?? message?.audio;
    if (!message || !voice || !loadMatchContext || !audioMatcher) return null;

    const file = await filePromise;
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

    const mimeType = voice.mime_type ?? 'audio/ogg';
    const voiceDuration = formatVoiceDuration(voice.duration);
    const inputType = `Voice ${voiceDuration}` as const;

    try {
      const context = await loadMatchContext(message.chat.id);
      const singlePass = await analyzeAudioMessageWithAi({
        config: audioMatcher,
        audio: { bytes: file.bytes, mimeType },
        products: context.products,
        synonyms: context.synonyms,
        recentMessages: context.recentMessages,
      });

      if (singlePass.status === 'ok') {
        const text = singlePass.transcript.slice(0, 2000);
        if (text.length === 0) {
          console.warn('[telegram] Voice transcript was empty; ignored.');
          return {
            status: 'ignored',
            outcome: { kind: 'ok', data: { status: 'ignored', reason: 'empty_transcript' } },
          };
        }
        const matchedProduct = singlePass.match.sku
          ? (context.products.find((item) => item.sku === singlePass.match.sku) ?? null)
          : null;
        return {
          status: 'ok',
          text,
          voiceDuration,
          inputType,
          matchOverride: {
            product: matchedProduct,
            confidence: singlePass.match.confidence,
            matchedRule: `ai:${singlePass.match.model}`,
            source: 'ai',
            intent: singlePass.match.intent,
            sendImage: singlePass.match.sendImage,
            readyForPaymentQr: singlePass.match.readyForPaymentQr,
            reason: singlePass.match.reason,
            ...(singlePass.match.suggestedReply
              ? { suggestedReply: singlePass.match.suggestedReply }
              : {}),
          },
        };
      }
      console.warn(
        `[telegram] Single-pass audio failed (${singlePass.status}${
          singlePass.status === 'failed' ? `: ${singlePass.reason}` : ''
        }); falling back to transcribeAudio`
      );
    } catch (error) {
      const detail = error instanceof Error ? error.name : 'unknown_error';
      console.warn(`[telegram] Single-pass audio error (${detail}); falling back to transcribeAudio`);
    }

    const transcribed = await transcribeAudio(transcription ?? {}, { bytes: file.bytes, mimeType });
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
    if (text.length === 0) {
      console.warn('[telegram] Voice transcript was empty; ignored.');
      return {
        status: 'ignored',
        outcome: { kind: 'ok', data: { status: 'ignored', reason: 'empty_transcript' } },
      };
    }
    return { status: 'ok', text, voiceDuration, inputType };
  }

  async function handleUpdate(
    update: TelegramUpdate,
    pending: {
      prefetchedVoice: Promise<PrefetchedVoiceResult | null> | null;
      downloadedFile: Promise<TelegramFileResult> | null;
    }
  ): Promise<void> {
    if (stopped) return;
    try {
      const resolvedVoice = pending.downloadedFile
        ? await resolveSinglePassVoice(update, pending.downloadedFile)
        : pending.prefetchedVoice
          ? await pending.prefetchedVoice
          : null;
      if (stopped) return;
      const outcome = await processTelegramUpdate({
        update,
        botToken,
        workflowService,
        ...(transcription ? { transcription } : {}),
        realtime,
        ...(resolvedVoice ? { prefetchedVoice: resolvedVoice } : {}),
      });
      if (outcome.kind === 'error') {
        console.warn(`[telegram:poll] Update ${update.update_id} error: ${outcome.code}`);
      } else {
        const status = typeof outcome.data.status === 'string' ? outcome.data.status : 'ok';
        const replySent = outcome.meta?.reply_sent;
        console.log(
          `[telegram:poll] Update ${update.update_id} -> ${status}${
            typeof replySent === 'boolean' ? ` (reply_sent=${replySent})` : ''
          }`
        );
      }
    } catch (error) {
      const detail = error instanceof Error ? error.name : 'unknown_error';
      console.warn(`[telegram:poll] Update ${update.update_id} failed: ${detail}`);
    }
  }

  function enqueueUpdate(update: TelegramUpdate): void {
    const message = update.message;
    const chatKey = message ? String(message.chat.id) : `update:${update.update_id}`;

    if (message && shouldShowTyping(update)) {
      void sendTelegramChatAction(botToken, message.chat.id, 'typing');
    }

    const voice = message && (message.text?.trim() ?? '').length === 0
      ? (message.voice ?? message.audio)
      : undefined;

    // Single-pass audio downloads concurrently right away, then runs 1 combined Gemini call per
    // update in order so follow-up voice notes always see the previous reply in recentMessages.
    const downloadedFile =
      voice && useSinglePassAudio ? downloadTelegramFile(botToken, voice.file_id) : null;
    const prefetchedVoice =
      voice && !useSinglePassAudio
        ? prefetchTelegramVoice({
            update,
            botToken,
            ...(transcription ? { transcription } : {}),
          })
        : null;

    const previous = chatQueues.get(chatKey) ?? Promise.resolve();
    const task = previous.then(() => handleUpdate(update, { prefetchedVoice, downloadedFile }));
    chatQueues.set(chatKey, task);
    activeTasks.add(task);
    void task.finally(() => {
      activeTasks.delete(task);
      if (chatQueues.get(chatKey) === task) {
        chatQueues.delete(chatKey);
      }
    });
  }

  async function runLoop(): Promise<void> {
    let isWebhookCleared = false;
    let offset: number | undefined;

    while (!stopped) {
      if (!isWebhookCleared) {
        const cleared = await deleteTelegramWebhook(botToken, { dropPendingUpdates: false });
        if (cleared.status === 'ok') {
          isWebhookCleared = true;
        } else {
          console.warn(`[telegram:poll] deleteWebhook failed: ${cleared.reason}`);
        }
      }

      if (stopped) break;

      const batch = await fetchTelegramUpdates({
        botToken,
        ...(offset !== undefined ? { offset } : {}),
        timeoutSeconds: pollTimeoutSeconds,
        signal: abortController.signal,
      });

      if (batch.status === 'failed') {
        if (batch.aborted || stopped) break;
        console.warn(`[telegram:poll] getUpdates failed: ${batch.reason}`);
        const waitMs = batch.errorCode === 409 ? conflictRetryDelayMs : retryDelayMs;
        await delay(waitMs, abortController.signal);
        continue;
      }

      for (const rawUpdate of batch.updates) {
        if (stopped) break;
        const updateId = readUpdateId(rawUpdate);
        if (updateId !== null) {
          offset = updateId + 1;
        }

        const parsed = telegramUpdateSchema.safeParse(rawUpdate);
        if (!parsed.success) {
          console.warn(
            `[telegram:poll] Skipped invalid update${updateId !== null ? ` ${updateId}` : ''}.`
          );
          continue;
        }

        enqueueUpdate(parsed.data);
      }
    }
  }

  return {
    start() {
      if (loopPromise || stopped) return;
      loopPromise = runLoop();
    },
    async stop() {
      if (stopped) return;
      stopped = true;
      abortController.abort();
      if (loopPromise) {
        await loopPromise;
        loopPromise = null;
      }
      if (activeTasks.size > 0) {
        await Promise.allSettled([...activeTasks]);
      }
    },
  };
}
