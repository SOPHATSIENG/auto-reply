import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4141),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  WEB_ORIGIN: z.url().default('http://localhost:3000'),
  AI_WORKER_URL: z.url().optional(),
  API_WRITE_TOKEN: z
    .string()
    .min(16, 'API_WRITE_TOKEN must be at least 16 characters.')
    .refine((value) => value !== 'change_me_local_write_token_32chars', {
      message: 'Set API_WRITE_TOKEN to a local secret instead of the example placeholder.',
    }),
  // Telegram bot credentials stay server-side. Empty string means "not configured yet".
  TELEGRAM_BOT_TOKEN: z
    .string()
    .regex(/^\d+:[A-Za-z0-9_-]{30,}$/, 'TELEGRAM_BOT_TOKEN must look like <bot_id>:<secret>.')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  TELEGRAM_BOT_USERNAME: z
    .string()
    .regex(/^[A-Za-z0-9_]{5,32}$/, 'TELEGRAM_BOT_USERNAME must be a bot username without @.')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  TELEGRAM_WEBHOOK_SECRET: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,256}$/, 'TELEGRAM_WEBHOOK_SECRET allows only A-Z, a-z, 0-9, _ and -.')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  // 'polling' uses Bot API getUpdates (no ngrok/tunnel needed); 'webhook' expects POST /webhooks/telegram.
  TELEGRAM_MODE: z
    .enum(['polling', 'webhook'])
    .optional()
    .or(z.literal('').transform(() => undefined)),
  // Optional payment QR image (apps/api/private/... or /assets/... or https://...) sent only
  // when the owner approves an ABA / KHQR ticket. Server-side only.
  PAYMENT_QR_IMAGE_PATH: z
    .string()
    .trim()
    .min(1)
    .max(512)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  // Speech-to-text for voice notes. Server-side only; empty string means "not configured yet".
  GEMINI_API_KEY: z
    .string()
    .min(20, 'GEMINI_API_KEY looks too short.')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  OPENAI_API_KEY: z
    .string()
    .min(20, 'OPENAI_API_KEY looks too short.')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  TRANSCRIBE_PROVIDER: z
    .enum(['gemini', 'openai'])
    .optional()
    .or(z.literal('').transform(() => undefined)),
  TRANSCRIBE_MODEL: z
    .string()
    .regex(/^[A-Za-z0-9._-]{3,64}$/, 'TRANSCRIBE_MODEL allows only letters, digits, dot, dash and underscore.')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  AI_MATCH_MODEL: z
    .string()
    .regex(/^[A-Za-z0-9._-]{3,64}$/, 'AI_MATCH_MODEL allows only letters, digits, dot, dash and underscore.')
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export type ApiEnv = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv = process.env): ApiEnv {
  return envSchema.parse(source);
}
