import { randomUUID } from 'node:crypto';
import {
  CHANNEL_KEYS,
  appendOwnerReply,
  approveApprovalTicket,
  confirmOrderPayment,
  deleteThreadById,
  dispatchOrderRecord,
  findApprovalByThreadId,
  findRecentMessagesByExternalThread,
  findTelegramChatIdByThreadId,
  findThreadById,
  listApprovalTickets,
  listOrders as listOrderRows,
  listProducts as listProductRows,
  listThreads as listThreadRows,
  markApprovalTicketOutOfStock,
  recordSimulatedWebhook,
  type ApprovalRow,
  type ChannelKey,
  type Database,
  type MessageRow,
  type OrderRow,
  type ThreadRow,
  type ThreadWithMessages,
} from '@shop-bot/db';
import {
  createConfigurationService,
  type ConfigurationSnapshotDto,
  type ReplyTemplatesDto,
  type SynonymDto,
} from './configuration_service';
import { toCatalogProduct, type CatalogProduct } from './catalog_service';
import {
  analyzeMessageWithAi,
  isAiMatcherConfigured,
  type AiMatcherConfig,
  type AiMatchIntent,
} from './ai_matcher_service';

const KHMER_SCRIPT_PATTERN = /[\u1780-\u17FF]/;
const TRACE_TONES = ['warning', 'primary', 'success', 'info'] as const;
const MESSAGE_TIME_FORMATTER = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Phnom_Penh',
});

export type TraceTone = (typeof TRACE_TONES)[number];

export interface ChatMessageDto {
  id: string;
  sender: 'customer' | 'bot' | 'owner';
  text: string;
  timestamp: string;
  is_voice: boolean;
  voice_duration: string | null;
  is_photo: boolean;
  sku_card: {
    sku: string;
    name: string;
    price: number;
    qty: number;
    image?: string;
  } | null;
  pipeline_tag: string | null;
}

export interface ConversationThreadDto {
  id: string;
  thread_id: string;
  customer: string;
  channel: ChannelKey;
  input_type: string;
  summary: string;
  matched_sku: string;
  matched_display: string;
  confidence: number;
  status: 'Auto-Replied' | 'Pending Owner' | 'Owner Replied';
  messages: ChatMessageDto[];
  trace: { step: string; detail: string; tone: TraceTone }[];
}

export interface ApprovalTicketDto {
  id: string;
  customer: string;
  channel: ChannelKey;
  badge_text: string;
  confidence: number;
  customer_summary: string;
  customer_message: string;
  matched_sku: string;
  matched_label: string;
  matched_price: number;
  stock_qty: number;
  draft_reply: string;
  status: 'pending' | 'approved' | 'oos';
  time_ago: string;
  is_khmer: boolean;
  resolved_note: string | null;
}

export interface OrderRecordDto {
  id: string;
  customer: string;
  channel: ChannelKey;
  phone: string;
  address: string;
  sku: string;
  product: string;
  qty: number;
  stock_before: number;
  delivery_fee: number;
  delivery_label: string;
  total: number;
  bank: string;
  reference: string;
  ocr_confidence: number;
  status: 'pending' | 'paid' | 'dispatched';
  stock_deducted: boolean;
}

export interface WorkspaceSnapshotDto {
  products: CatalogProduct[];
  configuration: ConfigurationSnapshotDto;
  synonyms: SynonymDto[];
  threads: ConversationThreadDto[];
  approvals: ApprovalTicketDto[];
  orders: OrderRecordDto[];
}

export type SimulateInputType = 'Text' | 'Voice 0:09' | 'Photo' | 'Voice + Photo';

export interface SimulateWebhookInput {
  customer: string;
  channel: ChannelKey;
  // "Voice <m:ss>" is allowed so a real voice note can keep its own duration label.
  input_type: SimulateInputType | `Voice ${string}`;
  message: string;
  // Real voice-note length in m:ss, when the message came from audio.
  voice_duration?: string;
  external_message_id?: string;
  // Deterministic thread key (e.g. "tg:<chat_id>") so repeated messages stay in one thread.
  external_thread_id?: string;
  // Precomputed match (e.g. single-pass audio transcription + matching) so simulateWebhook skips
  // a second LLM round-trip while keeping pricing, stock, and threshold gating in this layer.
  match_override?: SimulationMatchOverride;
}

export interface SimulationResultDto {
  matched_product: CatalogProduct | null;
  confidence: number;
  routed_to: 'auto-reply' | 'ask-owner';
  reply_text: string;
  thread_id: string;
  thread: ConversationThreadDto;
  approval: ApprovalTicketDto | null;
  deduplicated: boolean;
}

export interface OwnerQrAlert {
  ownerTelegramId: string;
  ticketId: string;
  customer: string;
  productLabel: string;
  priceUsd: number;
}

export type SimulateWebhookOutcome =
  | {
      status: 'ok';
      result: SimulationResultDto;
      productImageUrl?: string;
      ownerAlert?: OwnerQrAlert;
    }
  | { status: 'duplicate'; result: SimulationResultDto }
  | { status: 'duplicate_unresolved' };

export interface ApproveTicketInput {
  edited_reply: string;
  stock_override: number;
}

export type SendManualReplyOutcome =
  | { status: 'replied'; thread: ConversationThreadDto }
  | { status: 'not_found' };

export type ApprovalOutcome =
  | {
      status: 'resolved';
      approval: ApprovalTicketDto;
      previous_badge_text?: string;
      thread: ConversationThreadDto | null;
      product: CatalogProduct | null;
    }
  | { status: 'not_found' }
  | { status: 'already_resolved' };

export type OrderOutcome =
  | {
      status: 'ok';
      order: OrderRecordDto;
      product: CatalogProduct | null;
      changed: boolean;
    }
  | { status: 'not_found' }
  | { status: 'already_dispatched' };

export interface WorkflowService {
  getWorkspace: () => Promise<WorkspaceSnapshotDto>;
  listThreads: () => Promise<ConversationThreadDto[]>;
  getThread: (threadId: string) => Promise<ConversationThreadDto | null>;
  getTelegramChatId: (threadId: string) => Promise<string | null>;
  deleteThread: (threadId: string) => Promise<boolean>;
  listApprovals: () => Promise<ApprovalTicketDto[]>;
  listOrders: () => Promise<OrderRecordDto[]>;
  sendManualReply: (threadId: string, text: string) => Promise<SendManualReplyOutcome>;
  approveTicket: (ticketId: string, input: ApproveTicketInput) => Promise<ApprovalOutcome>;
  markTicketOutOfStock: (ticketId: string) => Promise<ApprovalOutcome>;
  confirmOrder: (orderId: string) => Promise<OrderOutcome>;
  dispatchOrder: (orderId: string) => Promise<OrderOutcome>;
  simulateWebhook: (input: SimulateWebhookInput) => Promise<SimulateWebhookOutcome>;
}

export interface TemplatePair {
  kh: string;
  en: string;
}

export interface SimulationTemplates {
  instock: TemplatePair;
  oos: TemplatePair;
  payment?: TemplatePair;
}

export interface MatchableProduct {
  name: string;
  qty: number;
  price: number;
  deliveryNote: string;
}

export interface SimulationDecision {
  product: CatalogProduct | null;
  confidence: number;
  matchedRule?: string;
  autoReply: boolean;
  routedTo: 'auto-reply' | 'ask-owner';
  isKhmer: boolean;
  replyText: string;
  approvalDraftReply?: string;
  needsPaymentQrApproval: boolean;
  productImageUrl?: string;
}

export interface SimulationMatchOverride {
  product: CatalogProduct | null;
  confidence: number;
  matchedRule?: string;
  source: 'ai' | 'rules';
  intent?: AiMatchIntent;
  sendImage?: boolean;
  readyForPaymentQr?: boolean;
  reason?: string;
  suggestedReply?: string;
}

export function isKhmerMessage(text: string): boolean {
  return KHMER_SCRIPT_PATTERN.test(text);
}

// Mirrors apps/web/src/context/ShopBotContext.tsx interpolateTemplate so simulator replies use
// the same four supported variables and the same delivery-note fallback.
export function interpolateTemplate(
  template: string,
  product: MatchableProduct,
  phnomPenhFee: number
): string {
  const deliveryText =
    product.deliveryNote || `Same-day Phnom Penh ($${phnomPenhFee.toFixed(2)})`;
  return template
    .replace(/\{\{product_name\}\}/g, product.name)
    .replace(/\{\{stock_qty\}\}/g, String(product.qty))
    .replace(/\{\{price_usd\}\}/g, `$${product.price.toFixed(2)}`)
    .replace(/\{\{delivery_note\}\}/g, deliveryText);
}

const GENERIC_MATCH_STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'you',
  'your',
  'have',
  'want',
  'see',
  'show',
  'photo',
  'photos',
  'image',
  'images',
  'pic',
  'picture',
  'pictures',
  'details',
  'detail',
  'price',
  'stock',
  'like',
  'yes',
  'new',
  'pcs',
  'pack',
  'size',
  'color',
  'from',
  'that',
  'this',
  'what',
  'about',
  'រូប',
  'ភាព',
  'រូបភាព',
]);

const ASCII_TOKEN_PATTERN = /^[a-z0-9]+$/;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesToken(normalizedMessage: string, token: string): boolean {
  if (ASCII_TOKEN_PATTERN.test(token)) {
    const pattern = new RegExp(`(?<![a-z0-9])${escapeRegExp(token)}(?![a-z0-9])`);
    return pattern.test(normalizedMessage);
  }
  return normalizedMessage.includes(token);
}

// Mirrors the prototype match order: synonyms, SKU, >=2 name tokens, 1 name token, fallback.
// Uses whole-word matching for Latin tokens and skips generic words ("photo", "រូប", "ភាព") so
// "photo" never matches "hot" and "product" never matches "pro".
export function matchMessageToProduct(
  message: string,
  products: CatalogProduct[],
  synonyms: SynonymDto[]
): { product?: CatalogProduct; confidence: number; matchedRule?: string } {
  const normalized = message.trim().toLowerCase();
  if (!normalized) return { confidence: 0.42 };

  for (const rule of synonyms) {
    for (const phrase of rule.phrases) {
      const candidate = phrase.trim().toLowerCase();
      if (candidate && normalized.includes(candidate)) {
        const product = products.find((item) => item.sku === rule.sku);
        if (product) {
          const score = Math.min(0.98, Number((0.78 + rule.boost).toFixed(2)));
          return { product, confidence: score, matchedRule: rule.label };
        }
      }
    }
  }

  let bestSingleMatch: { product: CatalogProduct; matchedRule: string } | null = null;
  let bestMultiMatch: { product: CatalogProduct; hits: number } | null = null;

  for (const product of products) {
    const skuLower = product.sku.toLowerCase();
    if (normalized.includes(skuLower)) {
      return { product, confidence: 0.96, matchedRule: product.sku };
    }
    const nameTokens = product.name
      .toLowerCase()
      .split(/[\s,()\-/]+/)
      .filter((token) => token.length > 2 && !GENERIC_MATCH_STOP_WORDS.has(token));
    const uniqueTokens = [...new Set(nameTokens)];
    const hits = uniqueTokens.filter((token) => matchesToken(normalized, token));
    if (hits.length >= 2) {
      if (!bestMultiMatch || hits.length > bestMultiMatch.hits) {
        bestMultiMatch = { product, hits: hits.length };
      }
    } else if (hits.length === 1 && !bestSingleMatch) {
      bestSingleMatch = { product, matchedRule: hits[0] ?? product.name };
    }
  }

  if (bestMultiMatch) {
    return {
      product: bestMultiMatch.product,
      confidence: 0.91,
      matchedRule: bestMultiMatch.product.name,
    };
  }
  if (bestSingleMatch) {
    return {
      product: bestSingleMatch.product,
      confidence: 0.74,
      matchedRule: bestSingleMatch.matchedRule,
    };
  }

  return { confidence: 0.58 };
}

function answerFocusedQuestion(input: {
  intent?: AiMatchIntent;
  product: CatalogProduct | null;
  isKhmer: boolean;
  hasConfidentMatch: boolean;
  canSendImage: boolean;
}): string | undefined {
  const { intent, product, isKhmer, hasConfidentMatch, canSendImage } = input;
  if (intent !== 'price_check' && intent !== 'stock_check' && intent !== 'photo_request' && intent !== 'clarification') {
    return undefined;
  }
  if (intent === 'clarification' || !product || !hasConfidentMatch) {
    return isKhmer
      ? 'បងចង់សួរអំពីទំនិញមួយណា? បងអាចប្រាប់ឈ្មោះ ឬម៉ូដែលបានទេ?'
      : 'Which item do you mean? Could you share the name or model?';
  }
  const { name, stock_qty: quantity, price_usd: price } = product;
  if (intent === 'price_check') {
    return isKhmer ? `${name} តម្លៃ $${price.toFixed(2)} បង។` : `${name} is $${price.toFixed(2)}.`;
  }
  if (intent === 'stock_check') {
    if (quantity === 0) {
      return isKhmer ? `${name} អស់ពីស្តុកហើយបង។` : `${name} is currently out of stock.`;
    }
    return isKhmer ? `${name} នៅសល់ ${quantity} ក្នុងស្តុកបង។` : `We have ${quantity} in stock for ${name}.`;
  }
  if (canSendImage) {
    return isKhmer ? `នេះជាទំនិញដែលបងសួរ៖ ${name}។` : `Here’s the item you asked about: ${name}.`;
  }
  return isKhmer ? `ខ្ញុំមិនទាន់មានរូបភាពរបស់ ${name} សម្រាប់ផ្ញើទេបង។` : `I don’t have a photo of ${name} to share.`;
}

export function decideSimulation(input: {
  message: string;
  products: CatalogProduct[];
  synonyms: SynonymDto[];
  templates: SimulationTemplates;
  confidenceThreshold: number;
  phnomPenhFee: number;
  matchOverride?: SimulationMatchOverride;
}): SimulationDecision {
  const { product, confidence, matchedRule } = input.matchOverride
    ? {
        product: input.matchOverride.product ?? undefined,
        confidence: input.matchOverride.confidence,
        matchedRule: input.matchOverride.matchedRule,
      }
    : matchMessageToProduct(input.message, input.products, input.synonyms);
  const picked = product ?? null;
  const isKhmer = isKhmerMessage(input.message);
  const deliveryNote = picked?.delivery_note ?? '';
  const needsPaymentQrApproval =
    Boolean(input.matchOverride?.readyForPaymentQr) ||
    (input.matchOverride?.intent === 'order_intent' && hasOrderCheckoutDetails(input.message));
  // Auto-reply whenever the product is in stock (qty >= 1) and confidence passes the threshold,
  // except checkout details which pause for owner ABA/KHQR approval.
  const autoReply =
    !needsPaymentQrApproval &&
    picked !== null &&
    picked.stock_qty > 0 &&
    confidence >= input.confidenceThreshold;
  const hasConfidentMatch = confidence >= input.confidenceThreshold;
  const isClarification = input.matchOverride?.intent === 'clarification';
  const productImageUrl =
    !needsPaymentQrApproval && picked && hasConfidentMatch && !isClarification
      ? picked.image_url
      : null;
  const focusedReply = needsPaymentQrApproval
    ? undefined
    : answerFocusedQuestion({
        ...(input.matchOverride?.intent ? { intent: input.matchOverride.intent } : {}),
        product: picked,
        isKhmer,
        hasConfidentMatch,
        canSendImage: Boolean(productImageUrl),
      });

  let replyText: string;
  let approvalDraftReply: string | undefined;
  if (needsPaymentQrApproval) {
    replyText = isKhmer
      ? `បាទ/ចាសអរគុណបង! អូនបានទទួលព័ត៌មានកម្ម៉ង់${picked ? ` ${picked.name}` : ''} របស់បងរួចរាល់ហើយ។ ម្ចាស់ហាងនឹងពិនិត្យ និងផ្ញើ QR ABA/KHQR ជូនបងដើម្បីទូទាត់បញ្ជាក់ឆាប់ៗនេះបង!`
      : `Thank you! I’ve received your order details${picked ? ` for ${picked.name}` : ''}. Our shop owner will review and send the ABA/KHQR payment QR shortly to confirm your order!`;
    const paymentTemplate = input.templates.payment
      ? isKhmer
        ? input.templates.payment.kh
        : input.templates.payment.en
      : '';
    if (paymentTemplate && picked) {
      approvalDraftReply = interpolateTemplate(
        paymentTemplate,
        {
          name: picked.name,
          qty: picked.stock_qty,
          price: picked.price_usd,
          deliveryNote,
        },
        input.phnomPenhFee
      );
    } else if (paymentTemplate) {
      approvalDraftReply = isKhmer
        ? 'សូមផ្ញើរូបភាពវិក្កយបត្រ ABA/KHQR មកកាន់ឆាតនេះ ដើម្បីបញ្ជាក់ការកម្ម៉ង់របស់បង។'
        : 'Please complete the ABA/KHQR transfer and send your payment slip here to confirm your order.';
    } else {
      approvalDraftReply = replyText;
    }
  } else if (focusedReply) {
    replyText = focusedReply;
  } else if (input.matchOverride?.suggestedReply) {
    replyText = input.matchOverride.suggestedReply;
  } else if (picked) {
    if (autoReply) {
      const template = isKhmer ? input.templates.instock.kh : input.templates.instock.en;
      replyText = interpolateTemplate(
        template,
        {
          name: picked.name,
          qty: picked.stock_qty,
          price: picked.price_usd,
          deliveryNote,
        },
        input.phnomPenhFee
      );
    } else if (picked.stock_qty === 0) {
      const template = isKhmer ? input.templates.oos.kh : input.templates.oos.en;
      replyText = interpolateTemplate(
        template,
        {
          name: picked.name,
          qty: picked.stock_qty,
          price: picked.price_usd,
          deliveryNote,
        },
        input.phnomPenhFee
      );
    } else {
      replyText = isKhmer
        ? `សួស្តីបង! ${picked.name} នៅសល់ ${picked.stock_qty} ក្នុងស្តុក តម្លៃ $${picked.price_usd.toFixed(2)} បង 😊 ចង់ឱ្យខ្ញុំផ្ញើរូបភាព ឬព័ត៌មានបន្ថែមប្រាប់ខ្ញុំបានណា!`
        : `Hi there! We have ${picked.name} (${picked.stock_qty} left) at $${picked.price_usd.toFixed(2)} 😊 Let me know if you'd like to see a photo or need more details!`;
    }
  } else {
    replyText = isKhmer
      ? 'សូមទោសបង! ខ្ញុំមិនទាន់ច្បាស់ថាបងចង់រកទំនិញមួយណាទេ 🙏 បងអាចប្រាប់ឈ្មោះទំនិញ ឬប្រភេទដែលបងចង់មើលបានទេ?'
      : "Sorry about that! I want to make sure I help you with the right item 😊 Which product or category are you looking for? Just tell me the name and I'll check right away!";
  }

  return {
    product: picked,
    confidence,
    ...(matchedRule === undefined ? {} : { matchedRule }),
    autoReply,
    routedTo: autoReply ? 'auto-reply' : 'ask-owner',
    isKhmer,
    replyText,
    ...(approvalDraftReply ? { approvalDraftReply } : {}),
    needsPaymentQrApproval,
    ...(productImageUrl ? { productImageUrl } : {}),
  };
}

function toChannelKey(value: string): ChannelKey {
  const channel = CHANNEL_KEYS.find((candidate) => candidate === value);
  if (!channel) throw new Error(`Unsupported channel in database: ${value}.`);
  return channel;
}

function toThreadStatus(value: string): ConversationThreadDto['status'] {
  if (value === 'Auto-Replied' || value === 'Pending Owner' || value === 'Owner Replied') {
    return value;
  }
  throw new Error(`Unsupported thread status: ${value}.`);
}

function toApprovalStatus(value: string): ApprovalTicketDto['status'] {
  if (value === 'pending' || value === 'approved' || value === 'oos') return value;
  throw new Error(`Unsupported approval status: ${value}.`);
}

function toOrderStatus(value: string): OrderRecordDto['status'] {
  if (value === 'pending' || value === 'paid' || value === 'dispatched') return value;
  throw new Error(`Unsupported order status: ${value}.`);
}

function toTraceTone(value: string): TraceTone {
  return TRACE_TONES.find((tone) => tone === value) ?? 'info';
}

function formatMessageTime(sentAt: Date): string {
  return MESSAGE_TIME_FORMATTER.format(sentAt).replace(/\u202f/g, ' ');
}

function formatTimeAgo(createdAt: Date, now = new Date()): string {
  const diffMs = Math.max(0, now.getTime() - createdAt.getTime());
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function toMessageSender(value: string): ChatMessageDto['sender'] {
  if (value === 'customer' || value === 'bot' || value === 'owner') return value;
  throw new Error(`Unsupported message sender: ${value}.`);
}

function toMessageDto(row: MessageRow): ChatMessageDto {
  return {
    id: row.id,
    sender: toMessageSender(row.sender),
    text: row.body,
    timestamp: formatMessageTime(row.sentAt),
    is_voice: row.isVoice,
    voice_duration: row.voiceDuration,
    is_photo: row.isPhoto,
    sku_card: row.skuCard ?? null,
    pipeline_tag: row.pipelineTag,
  };
}

function toThreadDto(item: ThreadWithMessages): ConversationThreadDto {
  const { thread } = item;
  return {
    id: thread.id,
    thread_id: thread.externalThreadId,
    customer: thread.customerName,
    channel: toChannelKey(thread.channel),
    input_type: thread.inputType,
    summary: thread.summary,
    matched_sku: thread.matchedSku ?? 'UNMATCHED',
    matched_display: thread.matchedDisplay ?? 'Needs Owner Review',
    confidence: Number(thread.confidence),
    status: toThreadStatus(thread.status),
    messages: item.messages.map(toMessageDto),
    trace: thread.pipelineTrace.map((step) => ({
      step: step.step,
      detail: step.detail,
      tone: toTraceTone(step.tone),
    })),
  };
}

function toApprovalDto(row: ApprovalRow): ApprovalTicketDto {
  return {
    id: row.id,
    customer: row.customerName,
    channel: toChannelKey(row.channel),
    badge_text: row.badgeText,
    confidence: Number(row.confidence),
    customer_summary: row.customerSummary,
    customer_message: row.customerMessage,
    matched_sku: row.matchedSku ?? 'UNMATCHED',
    matched_label: row.matchedLabel,
    matched_price: Number(row.matchedPriceUsd),
    stock_qty: row.stockQty,
    draft_reply: row.draftReply,
    status: toApprovalStatus(row.status),
    time_ago: formatTimeAgo(row.createdAt),
    is_khmer: row.isKhmer,
    resolved_note: row.resolvedNote,
  };
}

function toOrderDto(row: OrderRow): OrderRecordDto {
  return {
    id: row.id,
    customer: row.customerName,
    channel: toChannelKey(row.channel),
    phone: row.phone,
    address: row.address,
    sku: row.sku,
    product: row.productName,
    qty: row.quantity,
    stock_before: row.stockBefore,
    delivery_fee: Number(row.deliveryFeeUsd),
    delivery_label: row.deliveryLabel,
    total: Number(row.totalUsd),
    bank: row.bank,
    reference: row.reference,
    ocr_confidence: Number(row.ocrConfidence),
    status: toOrderStatus(row.status),
    stock_deducted: row.stockDeducted,
  };
}

const KHMER_DIGITS = '០១២៣៤៥៦៧៨៩';
const ORDER_CHECKOUT_HINT_PATTERN =
  /(ឈ្មោះ|ទីតាំង|អាសយដ្ឋាន|ផ្ទះ|ផ្លូវ|សង្កាត់|ខណ្ឌ|ភូមិ|ឃុំ|ស្រុក|ខេត្ត|លេខទូរស|ទូរសព្ទ|ទូរស័ព្ទ|address|location|deliver|street|\bst\.?\b|phone|\btel\b|name)/i;

function normalizeKhmerDigits(value: string): string {
  return value.replace(/[\u17E0-\u17E9]/g, (digit) => String(KHMER_DIGITS.indexOf(digit)));
}

function hasPhoneNumber(value: string): boolean {
  const normalized = normalizeKhmerDigits(value);
  const candidates = normalized.match(/\+?\d[\d\s\-().]{6,}\d/g) ?? [];
  return candidates.some((candidate) => {
    const digits = candidate.replace(/\D/g, '');
    return digits.length >= 8 && digits.length <= 12;
  });
}

// Catches customers who submit phone (ASCII or Khmer digits) + address/name details even if the
// AI forgets ready_for_payment_qr, so the bot never promises immediate shipping without QR review.
export function hasOrderCheckoutDetails(message: string): boolean {
  return hasPhoneNumber(message) && ORDER_CHECKOUT_HINT_PATTERN.test(message);
}

function toSimulationTemplates(templates: ReplyTemplatesDto): SimulationTemplates {
  return {
    instock: { kh: templates.instock.body_kh, en: templates.instock.body_en },
    oos: { kh: templates.oos.body_kh, en: templates.oos.body_en },
    payment: { kh: templates.payment.body_kh, en: templates.payment.body_en },
  };
}

function shortId(): string {
  return randomUUID().replace(/-/g, '').slice(0, 8);
}

function toCatalogProductList(rows: Awaited<ReturnType<typeof listProductRows>>): CatalogProduct[] {
  return rows.map(toCatalogProduct);
}

async function loadThreadDto(
  db: Database,
  threadId: string
): Promise<ConversationThreadDto | null> {
  const item = await findThreadById(db, threadId);
  return item ? toThreadDto(item) : null;
}

export function createWorkflowService(
  db: Database,
  options: { aiMatcher?: AiMatcherConfig } = {}
): WorkflowService {
  const configuration = createConfigurationService(db);

  async function loadWorkspaceConfiguration(): Promise<ConfigurationSnapshotDto> {
    const snapshot = await configuration.getConfiguration();
    if (!snapshot) throw new Error('Shop configuration is incomplete.');
    return snapshot;
  }

  async function resolveApprovalOutcome(
    outcome: Awaited<ReturnType<typeof approveApprovalTicket>>
  ): Promise<ApprovalOutcome> {
    if (outcome.status !== 'resolved') return outcome;
    const approval = toApprovalDto(outcome.ticket);
    const thread = outcome.thread ? await loadThreadDto(db, outcome.thread.id) : null;
    const product = outcome.product ? toCatalogProduct(outcome.product) : null;
    return {
      status: 'resolved',
      approval,
      previous_badge_text: outcome.previousBadgeText,
      thread,
      product,
    };
  }

  return {
    async getWorkspace() {
      const [productRows, config, synonyms, threadRows, approvalRows, orderRows] =
        await Promise.all([
          listProductRows(db),
          loadWorkspaceConfiguration(),
          configuration.listSynonyms(),
          listThreadRows(db),
          listApprovalTickets(db),
          listOrderRows(db),
        ]);
      return {
        products: toCatalogProductList(productRows),
        configuration: config,
        synonyms,
        threads: threadRows.map(toThreadDto),
        approvals: approvalRows.map(toApprovalDto),
        orders: orderRows.map(toOrderDto),
      };
    },
    async listThreads() {
      return (await listThreadRows(db)).map(toThreadDto);
    },
    async getThread(threadId) {
      return loadThreadDto(db, threadId);
    },
    async getTelegramChatId(threadId) {
      return findTelegramChatIdByThreadId(db, threadId);
    },
    async deleteThread(threadId) {
      const deleted = await deleteThreadById(db, threadId);
      return deleted !== null;
    },
    async listApprovals() {
      return (await listApprovalTickets(db)).map(toApprovalDto);
    },
    async listOrders() {
      return (await listOrderRows(db)).map(toOrderDto);
    },
    async sendManualReply(threadId, text) {
      const updated = await appendOwnerReply(db, {
        threadId,
        body: text,
        pipelineTag: 'manual.override -> send',
      });
      return updated ? { status: 'replied', thread: toThreadDto(updated) } : { status: 'not_found' };
    },
    async approveTicket(ticketId, input) {
      const outcome = await approveApprovalTicket(db, {
        ticketId,
        editedReply: input.edited_reply,
        stockOverride: input.stock_override,
        ownerMessageId: `owner-${randomUUID()}`,
      });
      return resolveApprovalOutcome(outcome);
    },
    async markTicketOutOfStock(ticketId) {
      const [templates, settings] = await Promise.all([
        configuration.getTemplates(),
        configuration.getSettings(),
      ]);
      if (!templates || !settings) throw new Error('Shop configuration is incomplete.');

      const outcome = await markApprovalTicketOutOfStock(db, {
        ticketId,
        ownerMessageId: `oos-${randomUUID()}`,
        buildOosReply: (ticket) =>
          interpolateTemplate(
            ticket.isKhmer ? templates.oos.body_kh : templates.oos.body_en,
            {
              name: ticket.matchedLabel,
              qty: 0,
              price: Number(ticket.matchedPriceUsd),
              deliveryNote: ticket.isKhmer ? 'កំពុងបញ្ជាទិញបន្ថែមឆាប់ៗនេះ' : 'Restocking soon',
            },
            settings.phnom_penh_fee_usd
          ),
      });
      return resolveApprovalOutcome(outcome);
    },
    async confirmOrder(orderId) {
      const outcome = await confirmOrderPayment(db, orderId);
      if (outcome.status === 'not_found') return { status: 'not_found' };
      if (outcome.status === 'already_dispatched') return { status: 'already_dispatched' };
      return {
        status: 'ok',
        order: toOrderDto(outcome.order),
        product: outcome.product ? toCatalogProduct(outcome.product) : null,
        changed: outcome.status === 'confirmed',
      };
    },
    async dispatchOrder(orderId) {
      const outcome = await dispatchOrderRecord(db, orderId);
      if (outcome.status === 'not_found') return { status: 'not_found' };
      return {
        status: 'ok',
        order: toOrderDto(outcome.order),
        product: outcome.product ? toCatalogProduct(outcome.product) : null,
        changed: outcome.status === 'dispatched',
      };
    },
    async simulateWebhook(input) {
      const externalMessageId = input.external_message_id ?? `sim_${randomUUID()}`;
      const [productRows, config, synonyms] = await Promise.all([
        listProductRows(db),
        loadWorkspaceConfiguration(),
        configuration.listSynonyms(),
      ]);
      const products = toCatalogProductList(productRows);

      let aiMatchOverride: SimulationMatchOverride | undefined = input.match_override;
      let matchTraceNote: string | undefined;
      if (aiMatchOverride) {
        const matchedProduct = aiMatchOverride.product;
        matchTraceNote = matchedProduct
          ? `AI (${aiMatchOverride.intent ?? 'product_inquiry'}) -> SKU: ${matchedProduct.sku} · qty: ${matchedProduct.stock_qty} · $${matchedProduct.price_usd.toFixed(0)} · ${aiMatchOverride.reason ?? 'Single-pass match'}`
          : `AI (${aiMatchOverride.intent ?? 'general_question'}) -> No exact SKU · ${aiMatchOverride.reason ?? 'Single-pass match'}`;
      } else if (isAiMatcherConfigured(options.aiMatcher)) {
        const recentMessages = input.external_thread_id
          ? await findRecentMessagesByExternalThread(db, input.channel, input.external_thread_id, 6)
          : [];
        const aiResult = await analyzeMessageWithAi({
          config: options.aiMatcher ?? {},
          message: input.message,
          products,
          synonyms,
          recentMessages,
        });
        if (aiResult.status === 'ok') {
          const matchedProduct = aiResult.match.sku
            ? (products.find((item) => item.sku === aiResult.match.sku) ?? null)
            : null;
          aiMatchOverride = {
            product: matchedProduct,
            confidence: aiResult.match.confidence,
            matchedRule: `ai:${aiResult.match.model}`,
            source: 'ai',
            intent: aiResult.match.intent,
            sendImage: aiResult.match.sendImage,
            readyForPaymentQr: aiResult.match.readyForPaymentQr,
            reason: aiResult.match.reason,
            ...(aiResult.match.suggestedReply
              ? { suggestedReply: aiResult.match.suggestedReply }
              : {}),
          };
          matchTraceNote = matchedProduct
            ? `AI (${aiResult.match.intent}) -> SKU: ${matchedProduct.sku} · qty: ${matchedProduct.stock_qty} · $${matchedProduct.price_usd.toFixed(0)} · ${aiResult.match.reason}`
            : `AI (${aiResult.match.intent}) -> No exact SKU · ${aiResult.match.reason}`;
        } else if (aiResult.status === 'failed') {
          matchTraceNote = `Rules fallback (AI ${aiResult.reason})`;
        }
      }

      const decision = decideSimulation({
        message: input.message,
        products,
        synonyms,
        templates: toSimulationTemplates(config.templates),
        confidenceThreshold: config.settings.confidence_threshold,
        phnomPenhFee: config.settings.phnom_penh_fee_usd,
        ...(aiMatchOverride ? { matchOverride: aiMatchOverride } : {}),
      });

      const product = decision.product;
      const now = new Date();
      const customer = input.customer.trim() || 'Guest Buyer';
      const channelPrefix = input.channel.toLowerCase().slice(0, 2);
      const threadId = `sim-${randomUUID()}`;
      const externalThreadId =
        input.external_thread_id ?? `thread_${channelPrefix}_${shortId()}`;
      const confidenceText = decision.confidence.toFixed(3);
      const threshold = config.settings.confidence_threshold;
      const productDisplay = product
        ? `${product.name.replace(' Mouse', '').replace(' Bookshelf', '')} ($${product.price_usd.toFixed(0)})`
        : 'Needs Owner Review';

      const trace: { step: string; detail: string; tone: TraceTone }[] = [
        {
          step: '1. message.in',
          detail: `Deduplicated ${externalMessageId} (${input.channel})`,
          tone: 'warning',
        },
        {
          step: input.input_type.includes('Voice')
            ? '2. voice.decode'
            : input.input_type.includes('Photo')
              ? '2. photo.scan'
              : '2. text.parse',
          detail: input.input_type.includes('Voice')
            ? `${decision.isKhmer ? 'Khmer' : 'English'} ${input.input_type} transcribed: "${input.message.slice(0, 80)}${input.message.length > 80 ? '…' : ''}"`
            : `${decision.isKhmer ? 'Khmer' : 'English'} ${input.input_type.toLowerCase()} received (${input.message.length} chars)`,
          tone: 'warning',
        },
        {
          step: '3. shop.match',
          detail: aiMatchOverride
            ? (matchTraceNote ?? 'AI analysis completed')
            : product
              ? `SKU: ${product.sku} · qty: ${product.stock_qty} · $${product.price_usd.toFixed(0)}${matchTraceNote ? ` · ${matchTraceNote}` : ''}`
              : `No SKU matched with high confidence${matchTraceNote ? ` · ${matchTraceNote}` : ''}`,
          tone: 'primary',
        },
        decision.needsPaymentQrApproval
          ? {
              step: '4. ask.owner',
              detail: 'Order details received -> Pending owner ABA/KHQR approval',
              tone: 'warning',
            }
          : decision.autoReply
            ? {
                step: '4. check.sure',
                detail: `Score ${decision.confidence.toFixed(2)} (>= ${threshold.toFixed(2)}) -> Auto-Reply`,
                tone: 'success',
              }
            : {
                step: '4. ask.owner',
                detail: product
                  ? `Score ${decision.confidence.toFixed(2)} / qty ${product.stock_qty} -> Escalated`
                  : `Score ${decision.confidence.toFixed(2)} (< ${threshold.toFixed(2)}) -> Escalated`,
                tone: 'info',
              },
      ];

      const botBody = decision.replyText;

      const outcome = await recordSimulatedWebhook(db, {
        channel: input.channel,
        externalMessageId,
        payload: {
          customer,
          channel: input.channel,
          input_type: input.input_type,
          message: input.message,
          external_message_id: externalMessageId,
        },
        thread: {
          id: threadId,
          externalThreadId,
          customerName: customer,
          channel: input.channel,
          inputType: input.input_type,
          summary: `${input.input_type} · ${product ? product.sku : 'General inquiry'}`,
          matchedSku: product ? product.sku : null,
          matchedDisplay: productDisplay,
          confidence: confidenceText,
          status: decision.needsPaymentQrApproval ? 'Pending Owner' : 'Auto-Replied',
          pipelineTrace: trace,
        },
        customerMessage: {
          id: `c-${randomUUID()}`,
          externalMessageId,
          body: input.message,
          isVoice: input.input_type.includes('Voice'),
          voiceDuration: input.input_type.includes('Voice')
            ? (input.voice_duration ?? '0:09')
            : null,
          isPhoto: input.input_type.includes('Photo'),
          skuCard: null,
          pipelineTag: null,
        },
        botMessage: {
          id: `b-${randomUUID()}`,
          externalMessageId: `${externalMessageId}:reply`,
          body: botBody,
          isVoice: false,
          voiceDuration: null,
          isPhoto: false,
          skuCard:
            decision.autoReply && product
              ? {
                  sku: product.sku,
                  name: product.name,
                  price: product.price_usd,
                  qty: product.stock_qty,
                  ...(product.image_url ? { image: product.image_url } : {}),
                }
              : null,
          pipelineTag: 'reply.write -> send',
        },
        // Queue checkout-detail messages as pending ABA/KHQR owner approvals; keep normal
        // product replies as resolved log rows.
        approval: {
          id: `apr-${shortId()}`,
          customerName: customer,
          channel: input.channel,
          badgeText: decision.needsPaymentQrApproval
            ? 'ABA / KHQR'
            : product && product.stock_qty === 0
              ? 'Out of stock'
              : `${decision.confidence.toFixed(2)} conf`,
          confidence: confidenceText,
          customerSummary: decision.needsPaymentQrApproval
            ? `Order details received · Send ABA/KHQR${product ? ` (${product.name})` : ''}`
            : `${input.message.slice(0, 72)}${input.message.length > 72 ? '…' : ''}`,
          customerMessage: input.message,
          matchedSku: product ? product.sku : null,
          matchedLabel: product ? product.name : 'Unmatched Inquiry',
          matchedPriceUsd: (product ? product.price_usd : 0).toFixed(2),
          stockQty: product ? product.stock_qty : 0,
          draftReply: decision.approvalDraftReply ?? decision.replyText,
          isKhmer: decision.isKhmer,
          status: decision.needsPaymentQrApproval ? 'pending' : 'approved',
        },
      });

      if (outcome.status === 'duplicate') {
        if (!outcome.threadId) return { status: 'duplicate_unresolved' };
        const existingThread = await loadThreadDto(db, outcome.threadId);
        if (!existingThread) return { status: 'duplicate_unresolved' };
        const existingApprovalRow = await findApprovalByThreadId(db, outcome.threadId);
        const existingApproval = existingApprovalRow ? toApprovalDto(existingApprovalRow) : null;
        const existingMessage = await findThreadById(db, outcome.threadId);
        const lastBotMessage = existingMessage?.messages
          .slice()
          .reverse()
          .find((message) => message.sender === 'bot');
        const existingProduct = existingThread.matched_sku
          ? (products.find((item) => item.sku === existingThread.matched_sku) ?? null)
          : null;
        return {
          status: 'duplicate',
          result: {
            matched_product: existingProduct,
            confidence: existingThread.confidence,
            routed_to: existingThread.status === 'Auto-Replied' ? 'auto-reply' : 'ask-owner',
            reply_text:
              existingApproval?.draft_reply ?? lastBotMessage?.body ?? decision.replyText,
            thread_id: existingThread.id,
            thread: existingThread,
            approval: existingApproval,
            deduplicated: true,
          },
        };
      }

      const thread = await loadThreadDto(db, outcome.threadId);
      if (!thread) throw new Error('Simulated webhook thread could not be loaded.');
      const approvalDto = outcome.approval ? toApprovalDto(outcome.approval) : null;
      return {
        status: 'ok',
        ...(decision.productImageUrl ? { productImageUrl: decision.productImageUrl } : {}),
        ...(decision.needsPaymentQrApproval && approvalDto
          ? {
              ownerAlert: {
                ownerTelegramId: config.settings.owner_telegram_id,
                ticketId: approvalDto.id,
                customer,
                productLabel: product ? product.name : 'Pending order',
                priceUsd: product ? product.price_usd : 0,
              },
            }
          : {}),
        result: {
          matched_product: product,
          confidence: decision.confidence,
          routed_to: decision.routedTo,
          reply_text: decision.replyText,
          thread_id: outcome.threadId,
          thread,
          approval: approvalDto,
          deduplicated: false,
        },
      };
    },
  };
}

// Re-exported for tests that build thread rows without touching the database.
export type { ThreadRow };
