import type {
  ApprovalTicket,
  Channel,
  ChannelSettings,
  ChatMessage,
  ConversationThread,
  DeliveryFees,
  OrderRecord,
  PipelineTraceStep,
  Product,
  ReplyTemplate,
  SynonymRule,
  TemplateKey,
} from '../types';

// Browser calls go through the same-origin Next.js proxy at /api/backend, which attaches the
// server-side API_WRITE_TOKEN. The token must never reach the browser bundle.
const API_BASE_URL = '/api/backend';

export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: unknown;
}

export interface CatalogProductDto {
  sku: string;
  name: string;
  specs: string;
  price_usd: number;
  stock_qty: number;
  delivery_note: string;
  image_url: string | null;
}

export interface UpsertProductPayload {
  sku: string;
  name: string;
  specs: string;
  price_usd: number;
  stock_qty?: number;
  delivery_note: string;
  image_url?: string | null;
}

export interface UpsertProductResult {
  product: Product;
  created: boolean;
}

export interface ReplyTemplateDto {
  body_kh: string;
  body_en: string;
  updated_at: string;
}

export type ReplyTemplatesDto = Record<TemplateKey, ReplyTemplateDto>;

export type ReplyTemplates = Record<TemplateKey, ReplyTemplate>;

export interface ShopSettingsDto {
  confidence_threshold: number;
  owner_telegram_id: string;
  phnom_penh_fee_usd: number;
  province_fee_usd: number;
  free_over_usd: number;
  updated_at: string;
}

export interface ShopSettingsSnapshot {
  confidenceThreshold: number;
  ownerTelegramId: string;
  deliveryFees: DeliveryFees;
}

export interface SynonymDto {
  id: string;
  label: string;
  phrases: string[];
  sku: string;
  boost: number;
}

export interface ChannelSettingDto {
  channel: Channel;
  name: string;
  webhook_path: string;
  description: string;
  is_enabled: boolean;
}

export interface ConfigurationDto {
  templates: ReplyTemplatesDto;
  settings: ShopSettingsDto;
  channels: ChannelSettingDto[];
}

export interface ConfigurationSnapshot extends ShopSettingsSnapshot {
  templates: ReplyTemplates;
  channels: ChannelSettings['channels'];
}

export interface WorkspaceSnapshot {
  products: Product[];
  templates: ReplyTemplates;
  deliveryFees: DeliveryFees;
  confidenceThreshold: number;
  ownerTelegramId: string;
  channels: ChannelSettings['channels'];
  synonyms: SynonymRule[];
  threads: ConversationThread[];
  approvals: ApprovalTicket[];
  orders: OrderRecord[];
}

export interface ChannelConfigurationInput {
  confidenceThreshold: number;
  ownerTelegramId: string;
  channels: { channel: Channel; enabled: boolean }[];
}

export interface ApprovalResolution {
  approval: ApprovalTicket;
  thread: ConversationThread | null;
  product: Product | null;
}

export interface OrderCycleResult {
  order: OrderRecord;
  product: Product | null;
  changed: boolean;
}

export interface WebhookSimulationResponse {
  matchedProduct: Product | null;
  confidence: number;
  routedTo: 'auto-reply' | 'ask-owner';
  replyText: string;
  threadId: string;
  thread: ConversationThread;
  approval: ApprovalTicket | null;
  deduplicated: boolean;
}

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: string, message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

interface ApiEnvelope {
  data: unknown;
  error: ApiErrorPayload | null;
  meta: Record<string, unknown>;
}

interface RequestOptions {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
}

interface ChatMessageDto {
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

interface ConversationThreadDto {
  id: string;
  thread_id: string;
  customer: string;
  channel: Channel;
  input_type: string;
  summary: string;
  matched_sku: string;
  matched_display: string;
  confidence: number;
  status: ConversationThread['status'];
  messages: ChatMessageDto[];
  trace: PipelineTraceStep[];
}

interface ApprovalTicketDto {
  id: string;
  customer: string;
  channel: Channel;
  badge_text: string;
  confidence: number;
  customer_summary: string;
  customer_message: string;
  matched_sku: string;
  matched_label: string;
  matched_price: number;
  stock_qty: number;
  draft_reply: string;
  status: ApprovalTicket['status'];
  time_ago: string;
  is_khmer: boolean;
  resolved_note: string | null;
}

interface OrderRecordDto {
  id: string;
  customer: string;
  channel: Channel;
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
  status: OrderRecord['status'];
  stock_deducted: boolean;
}

function invalidResponse(
  message = 'The Shop Bot API returned an unexpected response.'
): ApiClientError {
  return new ApiClientError('invalid_response', message, 0);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseEnvelope(payload: unknown): ApiEnvelope {
  if (!isRecord(payload)) throw invalidResponse();

  const rawError = payload.error;
  let error: ApiErrorPayload | null = null;
  if (rawError !== null && rawError !== undefined) {
    if (
      !isRecord(rawError) ||
      typeof rawError.code !== 'string' ||
      typeof rawError.message !== 'string'
    ) {
      throw invalidResponse();
    }
    error = { code: rawError.code, message: rawError.message, details: rawError.details };
  }

  return {
    data: payload.data ?? null,
    error,
    meta: isRecord(payload.meta) ? payload.meta : {},
  };
}

function parseChannel(value: unknown): Channel {
  if (value === 'Messenger' || value === 'Instagram' || value === 'Telegram') return value;
  throw invalidResponse();
}

function parseProductDto(value: unknown): CatalogProductDto {
  if (!isRecord(value)) throw invalidResponse();
  const imageUrl = value.image_url;
  if (
    typeof value.sku !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.specs !== 'string' ||
    typeof value.price_usd !== 'number' ||
    typeof value.stock_qty !== 'number' ||
    typeof value.delivery_note !== 'string' ||
    (imageUrl !== null && typeof imageUrl !== 'string')
  ) {
    throw invalidResponse();
  }
  return {
    sku: value.sku,
    name: value.name,
    specs: value.specs,
    price_usd: value.price_usd,
    stock_qty: value.stock_qty,
    delivery_note: value.delivery_note,
    image_url: imageUrl,
  };
}

function productFromDto(dto: CatalogProductDto): Product {
  return {
    sku: dto.sku,
    name: dto.name,
    specs: dto.specs,
    price: dto.price_usd,
    qty: dto.stock_qty,
    deliveryNote: dto.delivery_note,
    image: dto.image_url ?? undefined,
  };
}

function parseReplyTemplateDto(value: unknown): ReplyTemplateDto {
  if (
    !isRecord(value) ||
    typeof value.body_kh !== 'string' ||
    typeof value.body_en !== 'string' ||
    typeof value.updated_at !== 'string'
  ) {
    throw invalidResponse();
  }
  return { body_kh: value.body_kh, body_en: value.body_en, updated_at: value.updated_at };
}

function parseReplyTemplatesDto(value: unknown): ReplyTemplatesDto {
  if (!isRecord(value)) throw invalidResponse();
  return {
    instock: parseReplyTemplateDto(value.instock),
    oos: parseReplyTemplateDto(value.oos),
    payment: parseReplyTemplateDto(value.payment),
  };
}

function replyTemplatesFromDto(dto: ReplyTemplatesDto): ReplyTemplates {
  return {
    instock: { kh: dto.instock.body_kh, en: dto.instock.body_en },
    oos: { kh: dto.oos.body_kh, en: dto.oos.body_en },
    payment: { kh: dto.payment.body_kh, en: dto.payment.body_en },
  };
}

function parseShopSettingsDto(value: unknown): ShopSettingsDto {
  if (
    !isRecord(value) ||
    typeof value.confidence_threshold !== 'number' ||
    typeof value.owner_telegram_id !== 'string' ||
    typeof value.phnom_penh_fee_usd !== 'number' ||
    typeof value.province_fee_usd !== 'number' ||
    typeof value.free_over_usd !== 'number' ||
    typeof value.updated_at !== 'string'
  ) {
    throw invalidResponse();
  }
  return {
    confidence_threshold: value.confidence_threshold,
    owner_telegram_id: value.owner_telegram_id,
    phnom_penh_fee_usd: value.phnom_penh_fee_usd,
    province_fee_usd: value.province_fee_usd,
    free_over_usd: value.free_over_usd,
    updated_at: value.updated_at,
  };
}

function shopSettingsFromDto(dto: ShopSettingsDto): ShopSettingsSnapshot {
  return {
    confidenceThreshold: dto.confidence_threshold,
    ownerTelegramId: dto.owner_telegram_id,
    deliveryFees: {
      phnomPenh: dto.phnom_penh_fee_usd,
      province: dto.province_fee_usd,
      freeOver: dto.free_over_usd,
    },
  };
}

function parseSynonymDto(value: unknown): SynonymDto {
  if (!isRecord(value)) throw invalidResponse();
  const { id, label, phrases, sku, boost } = value;
  if (
    typeof id !== 'string' ||
    typeof label !== 'string' ||
    typeof sku !== 'string' ||
    typeof boost !== 'number' ||
    !Array.isArray(phrases) ||
    !phrases.every((item): item is string => typeof item === 'string')
  ) {
    throw invalidResponse();
  }
  return { id, label, phrases, sku, boost };
}

function synonymFromDto(dto: SynonymDto): SynonymRule {
  return { id: dto.id, label: dto.label, phrases: dto.phrases, sku: dto.sku, boost: dto.boost };
}

function parseChannelSettingDto(value: unknown): ChannelSettingDto {
  if (!isRecord(value)) throw invalidResponse();
  if (
    typeof value.name !== 'string' ||
    typeof value.webhook_path !== 'string' ||
    typeof value.description !== 'string' ||
    typeof value.is_enabled !== 'boolean'
  ) {
    throw invalidResponse();
  }
  return {
    channel: parseChannel(value.channel),
    name: value.name,
    webhook_path: value.webhook_path,
    description: value.description,
    is_enabled: value.is_enabled,
  };
}

function channelsFromDto(items: ChannelSettingDto[]): ChannelSettings['channels'] {
  const byChannel = new Map<Channel, ChannelSettings['channels'][Channel]>();
  for (const item of items) {
    byChannel.set(item.channel, {
      name: item.name,
      webhook: item.webhook_path,
      description: item.description,
      enabled: item.is_enabled,
    });
  }
  const messenger = byChannel.get('Messenger');
  const instagram = byChannel.get('Instagram');
  const telegram = byChannel.get('Telegram');
  if (!messenger || !instagram || !telegram) throw invalidResponse();
  return { Messenger: messenger, Instagram: instagram, Telegram: telegram };
}

function parseConfigurationDto(value: unknown): ConfigurationDto {
  if (!isRecord(value) || !Array.isArray(value.channels)) throw invalidResponse();
  return {
    templates: parseReplyTemplatesDto(value.templates),
    settings: parseShopSettingsDto(value.settings),
    channels: value.channels.map((item) => parseChannelSettingDto(item)),
  };
}

function configurationFromDto(dto: ConfigurationDto): ConfigurationSnapshot {
  const settings = shopSettingsFromDto(dto.settings);
  return {
    templates: replyTemplatesFromDto(dto.templates),
    confidenceThreshold: settings.confidenceThreshold,
    ownerTelegramId: settings.ownerTelegramId,
    deliveryFees: settings.deliveryFees,
    channels: channelsFromDto(dto.channels),
  };
}

function parseChatMessageDto(value: unknown): ChatMessageDto {
  if (!isRecord(value)) throw invalidResponse();
  const { id, sender, text, timestamp, is_voice, voice_duration, is_photo, sku_card, pipeline_tag } =
    value;
  if (
    typeof id !== 'string' ||
    (sender !== 'customer' && sender !== 'bot' && sender !== 'owner') ||
    typeof text !== 'string' ||
    typeof timestamp !== 'string' ||
    typeof is_voice !== 'boolean' ||
    (voice_duration !== null && typeof voice_duration !== 'string') ||
    typeof is_photo !== 'boolean' ||
    (pipeline_tag !== null && typeof pipeline_tag !== 'string')
  ) {
    throw invalidResponse();
  }

  let skuCard: ChatMessageDto['sku_card'] = null;
  if (sku_card !== null) {
    if (
      !isRecord(sku_card) ||
      typeof sku_card.sku !== 'string' ||
      typeof sku_card.name !== 'string' ||
      typeof sku_card.price !== 'number' ||
      typeof sku_card.qty !== 'number' ||
      (sku_card.image !== undefined && typeof sku_card.image !== 'string')
    ) {
      throw invalidResponse();
    }
    skuCard = {
      sku: sku_card.sku,
      name: sku_card.name,
      price: sku_card.price,
      qty: sku_card.qty,
      ...(typeof sku_card.image === 'string' ? { image: sku_card.image } : {}),
    };
  }

  return {
    id,
    sender,
    text,
    timestamp,
    is_voice,
    voice_duration,
    is_photo,
    sku_card: skuCard,
    pipeline_tag,
  };
}

function parseTraceStep(value: unknown): PipelineTraceStep {
  if (
    !isRecord(value) ||
    typeof value.step !== 'string' ||
    typeof value.detail !== 'string' ||
    (value.tone !== 'warning' &&
      value.tone !== 'primary' &&
      value.tone !== 'success' &&
      value.tone !== 'info')
  ) {
    throw invalidResponse();
  }
  return { step: value.step, detail: value.detail, tone: value.tone };
}

function parseThreadDto(value: unknown): ConversationThreadDto {
  if (!isRecord(value)) throw invalidResponse();
  const {
    id,
    thread_id,
    customer,
    channel,
    input_type,
    summary,
    matched_sku,
    matched_display,
    confidence,
    status,
    messages,
    trace,
  } = value;
  if (
    typeof id !== 'string' ||
    typeof thread_id !== 'string' ||
    typeof customer !== 'string' ||
    typeof input_type !== 'string' ||
    typeof summary !== 'string' ||
    typeof matched_sku !== 'string' ||
    typeof matched_display !== 'string' ||
    typeof confidence !== 'number' ||
    (status !== 'Auto-Replied' && status !== 'Pending Owner' && status !== 'Owner Replied') ||
    !Array.isArray(messages) ||
    !Array.isArray(trace)
  ) {
    throw invalidResponse();
  }
  return {
    id,
    thread_id,
    customer,
    channel: parseChannel(channel),
    input_type,
    summary,
    matched_sku,
    matched_display,
    confidence,
    status,
    messages: messages.map((item) => parseChatMessageDto(item)),
    trace: trace.map((item) => parseTraceStep(item)),
  };
}

function threadFromDto(dto: ConversationThreadDto): ConversationThread {
  const messages: ChatMessage[] = dto.messages.map((item) => ({
    id: item.id,
    sender: item.sender,
    text: item.text,
    timestamp: item.timestamp,
    isVoice: item.is_voice,
    voiceDuration: item.voice_duration ?? undefined,
    isPhoto: item.is_photo,
    skuCard: item.sku_card
      ? {
          sku: item.sku_card.sku,
          name: item.sku_card.name,
          price: item.sku_card.price,
          qty: item.sku_card.qty,
          image: item.sku_card.image,
        }
      : undefined,
    pipelineTag: item.pipeline_tag ?? undefined,
  }));
  return {
    id: dto.id,
    threadId: dto.thread_id,
    customer: dto.customer,
    channel: dto.channel,
    inputType: dto.input_type,
    summary: dto.summary,
    matchedSku: dto.matched_sku,
    matchedDisplay: dto.matched_display,
    confidence: dto.confidence,
    status: dto.status,
    messages,
    trace: dto.trace,
  };
}

function parseApprovalDto(value: unknown): ApprovalTicketDto {
  if (!isRecord(value)) throw invalidResponse();
  const {
    id,
    customer,
    badge_text,
    confidence,
    customer_summary,
    customer_message,
    matched_sku,
    matched_label,
    matched_price,
    stock_qty,
    draft_reply,
    status,
    time_ago,
    is_khmer,
    resolved_note,
  } = value;
  if (
    typeof id !== 'string' ||
    typeof customer !== 'string' ||
    typeof badge_text !== 'string' ||
    typeof confidence !== 'number' ||
    typeof customer_summary !== 'string' ||
    typeof customer_message !== 'string' ||
    typeof matched_sku !== 'string' ||
    typeof matched_label !== 'string' ||
    typeof matched_price !== 'number' ||
    typeof stock_qty !== 'number' ||
    typeof draft_reply !== 'string' ||
    (status !== 'pending' && status !== 'approved' && status !== 'oos') ||
    typeof time_ago !== 'string' ||
    typeof is_khmer !== 'boolean' ||
    (resolved_note !== null && typeof resolved_note !== 'string')
  ) {
    throw invalidResponse();
  }
  return {
    id,
    customer,
    channel: parseChannel(value.channel),
    badge_text,
    confidence,
    customer_summary,
    customer_message,
    matched_sku,
    matched_label,
    matched_price,
    stock_qty,
    draft_reply,
    status,
    time_ago,
    is_khmer,
    resolved_note,
  };
}

function approvalFromDto(dto: ApprovalTicketDto): ApprovalTicket {
  return {
    id: dto.id,
    customer: dto.customer,
    channel: dto.channel,
    badgeText: dto.badge_text,
    confidence: dto.confidence,
    customerSummary: dto.customer_summary,
    customerMessage: dto.customer_message,
    matchedSku: dto.matched_sku,
    matchedLabel: dto.matched_label,
    matchedPrice: dto.matched_price,
    stockQty: dto.stock_qty,
    draftReply: dto.draft_reply,
    status: dto.status,
    timeAgo: dto.time_ago,
    isKhmer: dto.is_khmer,
    resolvedNote: dto.resolved_note ?? undefined,
  };
}

function parseOrderDto(value: unknown): OrderRecordDto {
  if (!isRecord(value)) throw invalidResponse();
  const {
    id,
    customer,
    phone,
    address,
    sku,
    product,
    qty,
    stock_before,
    delivery_fee,
    delivery_label,
    total,
    bank,
    reference,
    ocr_confidence,
    status,
    stock_deducted,
  } = value;
  if (
    typeof id !== 'string' ||
    typeof customer !== 'string' ||
    typeof phone !== 'string' ||
    typeof address !== 'string' ||
    typeof sku !== 'string' ||
    typeof product !== 'string' ||
    typeof qty !== 'number' ||
    typeof stock_before !== 'number' ||
    typeof delivery_fee !== 'number' ||
    typeof delivery_label !== 'string' ||
    typeof total !== 'number' ||
    typeof bank !== 'string' ||
    typeof reference !== 'string' ||
    typeof ocr_confidence !== 'number' ||
    (status !== 'pending' && status !== 'paid' && status !== 'dispatched') ||
    typeof stock_deducted !== 'boolean'
  ) {
    throw invalidResponse();
  }
  return {
    id,
    customer,
    channel: parseChannel(value.channel),
    phone,
    address,
    sku,
    product,
    qty,
    stock_before,
    delivery_fee,
    delivery_label,
    total,
    bank,
    reference,
    ocr_confidence,
    status,
    stock_deducted,
  };
}

function orderFromDto(dto: OrderRecordDto): OrderRecord {
  return {
    id: dto.id,
    customer: dto.customer,
    channel: dto.channel,
    phone: dto.phone,
    address: dto.address,
    sku: dto.sku,
    product: dto.product,
    qty: dto.qty,
    stockBefore: dto.stock_before,
    deliveryFee: dto.delivery_fee,
    deliveryLabel: dto.delivery_label,
    total: dto.total,
    bank: dto.bank,
    reference: dto.reference,
    ocrConfidence: dto.ocr_confidence,
    status: dto.status,
    stockDeducted: dto.stock_deducted,
  };
}

function parseWorkspaceSnapshot(value: unknown): WorkspaceSnapshot {
  if (
    !isRecord(value) ||
    !Array.isArray(value.products) ||
    !Array.isArray(value.synonyms) ||
    !Array.isArray(value.threads) ||
    !Array.isArray(value.approvals) ||
    !Array.isArray(value.orders)
  ) {
    throw invalidResponse();
  }
  const configuration = configurationFromDto(parseConfigurationDto(value.configuration));
  return {
    products: value.products.map((item) => productFromDto(parseProductDto(item))),
    templates: configuration.templates,
    deliveryFees: configuration.deliveryFees,
    confidenceThreshold: configuration.confidenceThreshold,
    ownerTelegramId: configuration.ownerTelegramId,
    channels: configuration.channels,
    synonyms: value.synonyms.map((item) => synonymFromDto(parseSynonymDto(item))),
    threads: value.threads.map((item) => threadFromDto(parseThreadDto(item))),
    approvals: value.approvals.map((item) => approvalFromDto(parseApprovalDto(item))),
    orders: value.orders.map((item) => orderFromDto(parseOrderDto(item))),
  };
}

function parseSimulationResponse(value: unknown): WebhookSimulationResponse {
  if (!isRecord(value)) throw invalidResponse();
  const {
    matched_product,
    confidence,
    routed_to,
    reply_text,
    thread_id,
    thread,
    approval,
    deduplicated,
  } = value;
  if (
    typeof confidence !== 'number' ||
    (routed_to !== 'auto-reply' && routed_to !== 'ask-owner') ||
    typeof reply_text !== 'string' ||
    typeof thread_id !== 'string' ||
    typeof deduplicated !== 'boolean'
  ) {
    throw invalidResponse();
  }
  return {
    matchedProduct:
      matched_product === null ? null : productFromDto(parseProductDto(matched_product)),
    confidence,
    routedTo: routed_to,
    replyText: reply_text,
    threadId: thread_id,
    thread: threadFromDto(parseThreadDto(thread)),
    approval: approval === null ? null : approvalFromDto(parseApprovalDto(approval)),
    deduplicated,
  };
}

async function request(
  path: string,
  options: RequestOptions
): Promise<{ data: unknown; meta: Record<string, unknown> }> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method,
      headers: options.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
    });
  } catch {
    throw new ApiClientError(
      'network_error',
      'Cannot reach the Shop Bot backend. Make sure the web app and API server are running.',
      0
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw invalidResponse(
      `The Shop Bot API returned a non-JSON response (HTTP ${response.status}).`
    );
  }

  const envelope = parseEnvelope(payload);
  if (!response.ok || envelope.error) {
    const error = envelope.error ?? {
      code: 'request_failed',
      message: `Request failed with HTTP ${response.status}.`,
    };
    throw new ApiClientError(error.code, error.message, response.status, error.details);
  }

  return { data: envelope.data, meta: envelope.meta };
}

export async function fetchHealth(): Promise<{ status: 'ok'; database: 'up' }> {
  const { data } = await request('/health', { method: 'GET' });
  if (
    !isRecord(data) ||
    data.status !== 'ok' ||
    data.database !== 'up'
  ) {
    throw invalidResponse('The Shop Bot API returned an unexpected health response.');
  }
  return { status: 'ok', database: 'up' };
}

export async function fetchProducts(): Promise<Product[]> {
  const { data } = await request('/products', { method: 'GET' });
  if (!Array.isArray(data)) throw invalidResponse();
  return data.map((item) => productFromDto(parseProductDto(item)));
}

export async function upsertProduct(payload: UpsertProductPayload): Promise<UpsertProductResult> {
  const { data, meta } = await request('/products', { method: 'POST', body: payload });
  return {
    product: productFromDto(parseProductDto(data)),
    created: meta.created === true,
  };
}

export async function adjustProductStock(sku: string, delta: number): Promise<Product> {
  const { data } = await request(`/products/${encodeURIComponent(sku)}/stock`, {
    method: 'PATCH',
    body: { mode: 'adjust', delta },
  });
  return productFromDto(parseProductDto(data));
}

export interface ImportProductsPayload {
  url: string;
  preview: boolean;
  auth_header_name?: string;
  auth_token?: string;
  default_delivery_note?: string;
}

export interface ImportProductsResult {
  preview: boolean;
  items: {
    sku: string;
    name: string;
    specs: string;
    price_usd: number;
    stock_qty: number;
    delivery_note: string;
    image_url: string | null;
  }[];
  created_count: number;
  updated_count: number;
  skipped_count: number;
  detected_headers?: string[];
  skip_reasons?: Record<string, number>;
}

export async function importProductsFromApi(
  payload: ImportProductsPayload
): Promise<ImportProductsResult> {
  const { data } = await request('/products/import', {
    method: 'POST',
    body: payload,
  });
  if (!isRecord(data) || !Array.isArray(data.items)) throw invalidResponse();
  return {
    preview: Boolean(data.preview),
    items: data.items as ImportProductsResult['items'],
    created_count: typeof data.created_count === 'number' ? data.created_count : 0,
    updated_count: typeof data.updated_count === 'number' ? data.updated_count : 0,
    skipped_count: typeof data.skipped_count === 'number' ? data.skipped_count : 0,
  };
}

export async function importProductsFromCsv(payload: {
  csv_text: string;
  preview: boolean;
  default_delivery_note?: string;
}): Promise<ImportProductsResult> {
  const { data } = await request('/products/import-csv', {
    method: 'POST',
    body: payload,
  });
  if (!isRecord(data) || !Array.isArray(data.items)) throw invalidResponse();
  const detectedHeaders = Array.isArray(data.detected_headers)
    ? data.detected_headers.filter((item): item is string => typeof item === 'string')
    : undefined;
  const skipReasons = isRecord(data.skip_reasons)
    ? Object.fromEntries(
        Object.entries(data.skip_reasons).filter(
          (entry): entry is [string, number] => typeof entry[1] === 'number'
        )
      )
    : undefined;
  return {
    preview: Boolean(data.preview),
    items: data.items as ImportProductsResult['items'],
    created_count: typeof data.created_count === 'number' ? data.created_count : 0,
    updated_count: typeof data.updated_count === 'number' ? data.updated_count : 0,
    skipped_count: typeof data.skipped_count === 'number' ? data.skipped_count : 0,
    ...(detectedHeaders ? { detected_headers: detectedHeaders } : {}),
    ...(skipReasons ? { skip_reasons: skipReasons } : {}),
  };
}

export async function deleteProduct(sku: string): Promise<{ sku: string; deleted: boolean }> {
  const { data } = await request(`/products/${encodeURIComponent(sku)}`, {
    method: 'DELETE',
  });
  if (!isRecord(data) || typeof data.sku !== 'string') throw invalidResponse();
  return { sku: data.sku, deleted: Boolean(data.deleted) };
}

export interface BulkDeleteProductsResult {
  deleted_skus: string[];
  blocked_skus: string[];
}

export async function bulkDeleteProducts(skus: string[]): Promise<BulkDeleteProductsResult> {
  const { data } = await request('/products/bulk-delete', {
    method: 'POST',
    body: { skus },
  });
  if (
    !isRecord(data) ||
    !Array.isArray(data.deleted_skus) ||
    !Array.isArray(data.blocked_skus)
  ) {
    throw invalidResponse();
  }
  return {
    deleted_skus: data.deleted_skus.filter((item): item is string => typeof item === 'string'),
    blocked_skus: data.blocked_skus.filter((item): item is string => typeof item === 'string'),
  };
}

export async function createSynonym(phrase: string, sku: string): Promise<SynonymRule> {
  const { data } = await request('/synonyms', { method: 'POST', body: { phrase, sku } });
  return synonymFromDto(parseSynonymDto(data));
}

export async function deleteSynonym(id: string): Promise<SynonymRule> {
  const { data } = await request(`/synonyms/${encodeURIComponent(id)}`, { method: 'DELETE' });
  return synonymFromDto(parseSynonymDto(data));
}

export async function fetchConfiguration(): Promise<ConfigurationSnapshot> {
  const { data } = await request('/configuration', { method: 'GET' });
  return configurationFromDto(parseConfigurationDto(data));
}

export async function fetchWorkspace(): Promise<WorkspaceSnapshot> {
  const { data } = await request('/workspace', { method: 'GET' });
  return parseWorkspaceSnapshot(data);
}

export async function fetchThreads(): Promise<ConversationThread[]> {
  const { data } = await request('/threads', { method: 'GET' });
  if (!Array.isArray(data)) throw invalidResponse();
  return data.map((item) => threadFromDto(parseThreadDto(item)));
}

export async function saveTemplatesAndFees(
  templates: ReplyTemplates,
  fees: DeliveryFees
): Promise<ConfigurationSnapshot> {
  const { data } = await request('/configuration', {
    method: 'PATCH',
    body: {
      templates: {
        instock: { body_kh: templates.instock.kh, body_en: templates.instock.en },
        oos: { body_kh: templates.oos.kh, body_en: templates.oos.en },
        payment: { body_kh: templates.payment.kh, body_en: templates.payment.en },
      },
      settings: {
        phnom_penh_fee_usd: fees.phnomPenh,
        province_fee_usd: fees.province,
        free_over_usd: fees.freeOver,
      },
    },
  });
  return configurationFromDto(parseConfigurationDto(data));
}

export async function saveChannelsConfiguration(
  input: ChannelConfigurationInput
): Promise<ConfigurationSnapshot> {
  const { data } = await request('/configuration', {
    method: 'PATCH',
    body: {
      settings: {
        confidence_threshold: input.confidenceThreshold,
        owner_telegram_id: input.ownerTelegramId,
      },
      channels: input.channels,
    },
  });
  return configurationFromDto(parseConfigurationDto(data));
}

function parseApprovalResolution(value: unknown): ApprovalResolution {
  if (!isRecord(value)) throw invalidResponse();
  return {
    approval: approvalFromDto(parseApprovalDto(value.approval)),
    thread: value.thread === null ? null : threadFromDto(parseThreadDto(value.thread)),
    product: value.product === null ? null : productFromDto(parseProductDto(value.product)),
  };
}

export async function approveApprovalTicket(
  ticketId: string,
  editedReply: string,
  stockOverride: number,
  imageDataUrl?: string
): Promise<ApprovalResolution> {
  const { data } = await request(`/approvals/${encodeURIComponent(ticketId)}/approve`, {
    method: 'POST',
    body: {
      edited_reply: editedReply,
      stock_override: stockOverride,
      ...(imageDataUrl ? { image_data_url: imageDataUrl } : {}),
    },
  });
  return parseApprovalResolution(data);
}

export async function markApprovalOutOfStock(ticketId: string): Promise<ApprovalResolution> {
  const { data } = await request(`/approvals/${encodeURIComponent(ticketId)}/oos`, {
    method: 'POST',
  });
  return parseApprovalResolution(data);
}

export async function sendManualReply(threadId: string, text: string): Promise<ConversationThread> {
  const { data } = await request(`/threads/${encodeURIComponent(threadId)}/messages`, {
    method: 'POST',
    body: { text },
  });
  if (!isRecord(data)) throw invalidResponse();
  return threadFromDto(parseThreadDto(data.thread));
}

export async function deleteThread(threadId: string): Promise<void> {
  await request(`/threads/${encodeURIComponent(threadId)}`, {
    method: 'DELETE',
  });
}

function parseOrderCycleResult(value: unknown): OrderCycleResult {
  if (!isRecord(value) || typeof value.changed !== 'boolean') throw invalidResponse();
  return {
    order: orderFromDto(parseOrderDto(value.order)),
    product: value.product === null ? null : productFromDto(parseProductDto(value.product)),
    changed: value.changed,
  };
}

export async function confirmOrderPayment(orderId: string): Promise<OrderCycleResult> {
  const { data } = await request(`/orders/${encodeURIComponent(orderId)}/confirm`, {
    method: 'POST',
  });
  return parseOrderCycleResult(data);
}

export async function dispatchOrderRecord(orderId: string): Promise<OrderCycleResult> {
  const { data } = await request(`/orders/${encodeURIComponent(orderId)}/dispatch`, {
    method: 'POST',
  });
  return parseOrderCycleResult(data);
}

export async function postWebhookSimulation(input: {
  customer: string;
  channel: Channel;
  input_type: 'Text' | 'Voice 0:09' | 'Photo' | 'Voice + Photo';
  message: string;
  external_message_id?: string;
}): Promise<WebhookSimulationResponse> {
  const { data } = await request('/webhooks/simulate', { method: 'POST', body: input });
  return parseSimulationResponse(data);
}

export function parseRealtimeThreadEvent(payload: unknown): ConversationThread | null {
  if (!isRecord(payload)) return null;
  try {
    return threadFromDto(parseThreadDto(payload.thread));
  } catch {
    return null;
  }
}

export function parseRealtimeThreadDeletedEvent(payload: unknown): string | null {
  if (!isRecord(payload) || typeof payload.thread_id !== 'string' || !payload.thread_id) {
    return null;
  }
  return payload.thread_id;
}

export function parseRealtimeApprovalEvent(payload: unknown): ApprovalTicket | null {
  if (!isRecord(payload)) return null;
  try {
    return approvalFromDto(parseApprovalDto(payload.approval));
  } catch {
    return null;
  }
}
