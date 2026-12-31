import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const CHANNEL_CHECK = sql`channel in ('Messenger', 'Instagram', 'Telegram')`;

export const products = pgTable(
  'products',
  {
    sku: text('sku').primaryKey(),
    name: text('name').notNull(),
    specs: text('specs').notNull(),
    priceUsd: numeric('price_usd', { precision: 10, scale: 2 }).notNull(),
    stockQty: integer('stock_qty').notNull().default(0),
    deliveryNote: text('delivery_note').notNull(),
    imageUrl: text('image_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check('products_stock_qty_non_negative', sql`${table.stockQty} >= 0`)]
);

export const synonyms = pgTable('synonyms', {
  id: text('id').primaryKey(),
  label: text('label').notNull(),
  phrases: text('phrases').array().notNull(),
  sku: text('sku')
    .notNull()
    .references(() => products.sku, { onDelete: 'cascade' }),
  boost: numeric('boost', { precision: 4, scale: 2 }).notNull(),
  // Matching walks rules in order; newest rules take precedence, seed rows share one migration timestamp.
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const replyTemplates = pgTable(
  'reply_templates',
  {
    key: text('key').primaryKey(),
    bodyKh: text('body_kh').notNull(),
    bodyEn: text('body_en').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check('reply_templates_key_valid', sql`${table.key} in ('instock', 'oos', 'payment')`)]
);

export const shopSettings = pgTable(
  'shop_settings',
  {
    id: text('id').primaryKey().default('default'),
    confidenceThreshold: numeric('confidence_threshold', { precision: 4, scale: 2 })
      .notNull()
      .default('0.85'),
    ownerTelegramId: text('owner_telegram_id').notNull(),
    phnomPenhFeeUsd: numeric('phnom_penh_fee_usd', { precision: 10, scale: 2 }).notNull(),
    provinceFeeUsd: numeric('province_fee_usd', { precision: 10, scale: 2 }).notNull(),
    freeOverUsd: numeric('free_over_usd', { precision: 10, scale: 2 }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'shop_settings_confidence_threshold_range',
      sql`${table.confidenceThreshold} >= 0.50 and ${table.confidenceThreshold} <= 0.99`
    ),
    check('shop_settings_free_over_non_negative', sql`${table.freeOverUsd} >= 0`),
  ]
);

export const channelSettings = pgTable(
  'channel_settings',
  {
    channel: text('channel').primaryKey(),
    name: text('name').notNull(),
    webhookPath: text('webhook_path').notNull(),
    description: text('description').notNull(),
    isEnabled: boolean('is_enabled').notNull().default(true),
  },
  (table) => [check('channel_settings_channel_valid', CHANNEL_CHECK)]
);

export const threads = pgTable(
  'threads',
  {
    id: text('id').primaryKey(),
    externalThreadId: text('external_thread_id').notNull(),
    customerName: text('customer_name').notNull(),
    channel: text('channel').notNull(),
    inputType: text('input_type').notNull(),
    summary: text('summary').notNull(),
    matchedSku: text('matched_sku').references(() => products.sku, { onDelete: 'set null' }),
    matchedDisplay: text('matched_display'),
    confidence: numeric('confidence', { precision: 4, scale: 3 }).notNull(),
    status: text('status').notNull(),
    pipelineTrace: jsonb('pipeline_trace')
      .$type<{ step: string; detail: string; tone: string }[]>()
      .notNull()
      .default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('threads_external_thread_id_unique').on(table.channel, table.externalThreadId),
    check('threads_channel_valid', CHANNEL_CHECK),
    check(
      'threads_status_valid',
      sql`${table.status} in ('Auto-Replied', 'Pending Owner', 'Owner Replied')`
    ),
    index('threads_channel_idx').on(table.channel),
  ]
);

export const messages = pgTable(
  'messages',
  {
    id: text('id').primaryKey(),
    threadId: text('thread_id')
      .notNull()
      .references(() => threads.id, { onDelete: 'cascade' }),
    externalMessageId: text('external_message_id'),
    sender: text('sender').notNull(),
    body: text('body').notNull(),
    isVoice: boolean('is_voice').notNull().default(false),
    voiceDuration: text('voice_duration'),
    isPhoto: boolean('is_photo').notNull().default(false),
    skuCard: jsonb('sku_card').$type<{
      sku: string;
      name: string;
      price: number;
      qty: number;
      image?: string;
    }>(),
    pipelineTag: text('pipeline_tag'),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('messages_sender_valid', sql`${table.sender} in ('customer', 'bot', 'owner')`),
    uniqueIndex('messages_external_message_id_unique').on(table.externalMessageId),
    index('messages_thread_id_idx').on(table.threadId),
  ]
);

export const approvalTickets = pgTable(
  'approval_tickets',
  {
    id: text('id').primaryKey(),
    threadId: text('thread_id').references(() => threads.id, { onDelete: 'set null' }),
    customerName: text('customer_name').notNull(),
    channel: text('channel').notNull(),
    badgeText: text('badge_text').notNull(),
    confidence: numeric('confidence', { precision: 4, scale: 3 }).notNull(),
    customerSummary: text('customer_summary').notNull(),
    customerMessage: text('customer_message').notNull(),
    matchedSku: text('matched_sku').references(() => products.sku),
    matchedLabel: text('matched_label').notNull(),
    matchedPriceUsd: numeric('matched_price_usd', { precision: 10, scale: 2 }).notNull(),
    stockQty: integer('stock_qty').notNull(),
    draftReply: text('draft_reply').notNull(),
    status: text('status').notNull().default('pending'),
    isKhmer: boolean('is_khmer').notNull().default(false),
    resolvedNote: text('resolved_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (table) => [
    check('approval_tickets_channel_valid', CHANNEL_CHECK),
    check('approval_tickets_status_valid', sql`${table.status} in ('pending', 'approved', 'oos')`),
    check('approval_tickets_stock_qty_non_negative', sql`${table.stockQty} >= 0`),
    index('approval_tickets_status_idx').on(table.status),
  ]
);

export const orders = pgTable(
  'orders',
  {
    id: text('id').primaryKey(),
    customerName: text('customer_name').notNull(),
    channel: text('channel').notNull(),
    phone: text('phone').notNull(),
    address: text('address').notNull(),
    sku: text('sku')
      .notNull()
      .references(() => products.sku),
    productName: text('product_name').notNull(),
    quantity: integer('quantity').notNull(),
    stockBefore: integer('stock_before').notNull(),
    deliveryFeeUsd: numeric('delivery_fee_usd', { precision: 10, scale: 2 }).notNull(),
    deliveryLabel: text('delivery_label').notNull(),
    totalUsd: numeric('total_usd', { precision: 10, scale: 2 }).notNull(),
    bank: text('bank').notNull(),
    reference: text('reference').notNull(),
    ocrConfidence: numeric('ocr_confidence', { precision: 4, scale: 3 }).notNull(),
    status: text('status').notNull().default('pending'),
    stockDeducted: boolean('stock_deducted').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('orders_channel_valid', CHANNEL_CHECK),
    check('orders_status_valid', sql`${table.status} in ('pending', 'paid', 'dispatched')`),
    check('orders_quantity_positive', sql`${table.quantity} > 0`),
    check('orders_stock_before_non_negative', sql`${table.stockBefore} >= 0`),
    index('orders_status_idx').on(table.status),
  ]
);

export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    channel: text('channel').notNull(),
    externalMessageId: text('external_message_id').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('webhook_events_channel_message_unique').on(
      table.channel,
      table.externalMessageId
    ),
    check('webhook_events_channel_valid', CHANNEL_CHECK),
  ]
);
