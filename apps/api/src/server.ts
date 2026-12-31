import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';
import { sql } from 'drizzle-orm';
import {
  createDbClient,
  findRecentMessagesByExternalThread,
  listProducts as listProductRows,
} from '@shop-bot/db';
import { createApp } from './app';
import { parseEnv } from './config/env';
import { createCatalogService, toCatalogProduct } from './services/catalog_service';
import { createConfigurationService } from './services/configuration_service';
import { createWorkflowService } from './services/workflow_service';
import { isAiMatcherConfigured } from './services/ai_matcher_service';
import { createRealtimeServer, type RealtimeEmitter } from './services/realtime_service';
import {
  createTelegramPollingRunner,
  type TelegramPollingRunner,
} from './services/telegram_polling_service';
import { isTranscriptionConfigured } from './services/transcription_service';

// pnpm runs this server from apps/api, so load the monorepo-root .env explicitly.
config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

const env = parseEnv();
const { db, pool } = createDbClient(env.DATABASE_URL);
const telegramTranscriptionConfig = {
  ...(env.TRANSCRIBE_PROVIDER ? { provider: env.TRANSCRIBE_PROVIDER } : {}),
  ...(env.GEMINI_API_KEY ? { geminiApiKey: env.GEMINI_API_KEY } : {}),
  ...(env.OPENAI_API_KEY ? { openaiApiKey: env.OPENAI_API_KEY } : {}),
  ...(env.TRANSCRIBE_MODEL ? { model: env.TRANSCRIBE_MODEL } : {}),
};
const telegramTranscriptionEnabled = isTranscriptionConfigured(telegramTranscriptionConfig);
const aiMatcherConfig = {
  ...(env.GEMINI_API_KEY ? { geminiApiKey: env.GEMINI_API_KEY } : {}),
  ...(env.AI_MATCH_MODEL ? { model: env.AI_MATCH_MODEL } : {}),
};
const aiMatcherEnabled = isAiMatcherConfigured(aiMatcherConfig);
const configurationService = createConfigurationService(db);
const workflowService = createWorkflowService(db, { aiMatcher: aiMatcherConfig });
let realtimeEmitter: RealtimeEmitter | null = null;
const realtimeProxy: RealtimeEmitter = {
  emitThreadUpdated: (thread) => realtimeEmitter?.emitThreadUpdated(thread),
  emitThreadDeleted: (threadId) => realtimeEmitter?.emitThreadDeleted(threadId),
  emitApprovalUpdated: (approval) => realtimeEmitter?.emitApprovalUpdated(approval),
};

const app = createApp({
  checkDatabase: async () => {
    await db.execute(sql`select 1`);
  },
  catalogService: createCatalogService(db),
  configurationService,
  workflowService,
  webOrigin: env.WEB_ORIGIN,
  writeToken: env.API_WRITE_TOKEN,
  telegram: {
    botToken: env.TELEGRAM_BOT_TOKEN,
    webhookSecret: env.TELEGRAM_WEBHOOK_SECRET,
    transcription: telegramTranscriptionConfig,
  },
  ...(env.PAYMENT_QR_IMAGE_PATH ? { paymentQrImagePath: env.PAYMENT_QR_IMAGE_PATH } : {}),
  realtime: realtimeProxy,
});

const telegramMode = env.TELEGRAM_MODE ?? 'polling';
let telegramPolling: TelegramPollingRunner | null = null;
if (env.TELEGRAM_BOT_TOKEN && telegramMode === 'polling') {
  console.log('Telegram long polling enabled (no ngrok required)');
} else if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_WEBHOOK_SECRET) {
  console.log('Telegram webhook mode enabled at POST /webhooks/telegram');
} else {
  console.log('Telegram ingestion disabled: set TELEGRAM_BOT_TOKEN');
}

if (telegramTranscriptionEnabled) {
  console.log('Voice note transcription enabled (Khmer-first prompt)');
} else {
  console.log('Voice note transcription disabled: set GEMINI_API_KEY or OPENAI_API_KEY');
}

if (aiMatcherEnabled) {
  console.log('AI product matching enabled (Gemini structured JSON, rules fallback)');
} else {
  console.log('AI product matching disabled: set GEMINI_API_KEY to enable (using rules matcher)');
}

const server = createServer(app);
const realtime = createRealtimeServer({
  httpServer: server,
  webOrigin: env.WEB_ORIGIN,
  isDevelopment: env.NODE_ENV !== 'production',
});
realtimeEmitter = realtime.emitter;

server.listen(env.API_PORT, '0.0.0.0', () => {
  console.log(`Shop Bot API listening on port ${env.API_PORT} (Socket.IO realtime enabled)`);
  if (env.TELEGRAM_BOT_TOKEN && telegramMode === 'polling') {
    telegramPolling = createTelegramPollingRunner({
      botToken: env.TELEGRAM_BOT_TOKEN,
      workflowService,
      transcription: telegramTranscriptionConfig,
      audioMatcher: aiMatcherConfig,
      loadMatchContext: async (chatId) => {
        const [productRows, synonyms, recentMessages] = await Promise.all([
          listProductRows(db),
          configurationService.listSynonyms(),
          findRecentMessagesByExternalThread(db, 'Telegram', `tg:${chatId}`, 6),
        ]);
        return {
          products: productRows.map(toCatalogProduct),
          synonyms,
          recentMessages,
        };
      },
      realtime: realtimeProxy,
    });
    telegramPolling.start();
  }
});

function shutdown(signal: NodeJS.Signals): void {
  console.log(`${signal} received, shutting down`);
  const stopPolling = telegramPolling ? telegramPolling.stop() : Promise.resolve();
  void stopPolling
    .then(() => realtime.close())
    .then(() => {
      server.close(() => {
        void pool.end().then(() => process.exit(0));
      });
    });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
