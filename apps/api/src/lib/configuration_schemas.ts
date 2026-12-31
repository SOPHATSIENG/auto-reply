import { z } from 'zod';

export const MAX_TEMPLATE_BODY_LENGTH = 2000;
export const MAX_MONEY_USD = 99_999_999.99;

// The web interpolator only replaces these exact four tokens, so anything else would leak
// raw placeholders into customer replies.
const SUPPORTED_TEMPLATE_VARIABLES = new Set([
  '{{product_name}}',
  '{{stock_qty}}',
  '{{price_usd}}',
  '{{delivery_note}}',
]);
const TEMPLATE_TOKEN_PATTERN = /\{\{[\s\S]*?\}\}/g;

export function hasOnlySupportedTemplateVariables(body: string): boolean {
  const tokens = body.match(TEMPLATE_TOKEN_PATTERN) ?? [];
  return tokens.every((token) => SUPPORTED_TEMPLATE_VARIABLES.has(token));
}

export const templateBodySchema = z
  .string()
  .trim()
  .min(1, 'Template body is required.')
  .max(MAX_TEMPLATE_BODY_LENGTH, 'Template body is too long.')
  .refine(
    hasOnlySupportedTemplateVariables,
    'Use only {{product_name}}, {{stock_qty}}, {{price_usd}}, and {{delivery_note}} variables.'
  );

export const templateUpdateSchema = z.strictObject({
  body_kh: templateBodySchema,
  body_en: templateBodySchema,
});

export const updateTemplatesBodySchema = z.strictObject({
  instock: templateUpdateSchema,
  oos: templateUpdateSchema,
  payment: templateUpdateSchema,
});

function hasAtMostTwoDecimals(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

export const confidenceThresholdSchema = z
  .number()
  .refine(Number.isFinite, 'confidence_threshold must be a finite number.')
  .min(0.5)
  .max(0.99)
  .refine(hasAtMostTwoDecimals, 'confidence_threshold must be between 0.50 and 0.99 in steps of 0.01.');

export const moneyUsdSchema = z
  .number()
  .refine(Number.isFinite, 'Fee must be a finite number.')
  .min(0)
  .max(MAX_MONEY_USD)
  .refine(hasAtMostTwoDecimals, 'Fee must have at most 2 decimal places.');

export const ownerTelegramIdSchema = z
  .string()
  .trim()
  .min(1, 'owner_telegram_id is required.')
  .max(64, 'owner_telegram_id must be 64 characters or fewer.');

export const updateSettingsBodySchema = z
  .strictObject({
    confidence_threshold: confidenceThresholdSchema.optional(),
    owner_telegram_id: ownerTelegramIdSchema.optional(),
    phnom_penh_fee_usd: moneyUsdSchema.optional(),
    province_fee_usd: moneyUsdSchema.optional(),
    free_over_usd: moneyUsdSchema.optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'Provide at least one setting to update.',
  });

export const channelKeySchema = z.enum(['Messenger', 'Instagram', 'Telegram']);

export const channelEnabledSchema = z.strictObject({
  channel: channelKeySchema,
  enabled: z.boolean(),
});

export const updateChannelsBodySchema = z
  .array(channelEnabledSchema)
  .min(1, 'Provide at least one channel to update.')
  .max(3)
  .refine(
    (items) => new Set(items.map((item) => item.channel)).size === items.length,
    'Each channel may appear only once.'
  );

export const updateConfigurationBodySchema = z
  .strictObject({
    templates: updateTemplatesBodySchema.optional(),
    settings: updateSettingsBodySchema.optional(),
    channels: updateChannelsBodySchema.optional(),
  })
  .refine(
    (value) =>
      value.templates !== undefined || value.settings !== undefined || value.channels !== undefined,
    { message: 'Provide at least one configuration section to update.' }
  );
