import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import type { CatalogProduct, CatalogService } from './services/catalog_service';
import type { ConfigurationService, ConfigurationSnapshotDto } from './services/configuration_service';
import {
  decideSimulation,
  interpolateTemplate,
  isKhmerMessage,
  matchMessageToProduct,
  type ApprovalTicketDto,
  type ConversationThreadDto,
  type OrderRecordDto,
  type SimulationResultDto,
  type WorkflowService,
  type WorkspaceSnapshotDto,
} from './services/workflow_service';

const TEST_WRITE_TOKEN = 'test_write_token_0123456789abcdef';

const mxProduct: CatalogProduct = {
  sku: 'MX-MASTER-3',
  name: 'Logitech MX Master 3 Mouse',
  specs: 'Wireless · Ergonomic · 4000 DPI',
  price_usd: 109,
  stock_qty: 4,
  delivery_note: 'Same-day Phnom Penh (Free)',
  image_url: '/assets/images/mx_master_3_mouse_1798100906970.jpg',
};

const sonyLowProduct: CatalogProduct = {
  sku: 'SONY-XM5-SLV',
  name: 'Sony WH-1000XM5 (Silver)',
  specs: 'ANC · 30h battery',
  price_usd: 329,
  stock_qty: 1,
  delivery_note: 'Same-day Phnom Penh',
  image_url: null,
};

const cableProduct: CatalogProduct = {
  sku: 'CABLE-TRAY-BLK',
  name: 'Under-Desk Cable Tray',
  specs: 'Steel · Matte Black · 60cm',
  price_usd: 19,
  stock_qty: 0,
  delivery_note: 'Restocking Friday',
  image_url: null,
};

const sampleConfiguration: ConfigurationSnapshotDto = {
  templates: {
    instock: {
      body_kh: '{{product_name}} មានក្នុងស្តុក ({{stock_qty}}) តម្លៃ {{price_usd}}។ {{delivery_note}}',
      body_en: '{{product_name}} is in stock ({{stock_qty}} left) at {{price_usd}}. {{delivery_note}}',
      updated_at: '2026-12-25T00:00:00.000Z',
    },
    oos: {
      body_kh: '{{product_name}} អស់ស្តុកបណ្តោះអាសន្ន។',
      body_en: 'Sorry, {{product_name}} is currently out of stock.',
      updated_at: '2026-12-25T00:00:00.000Z',
    },
    payment: {
      body_kh: 'សូមផ្ញើរូបភាពវិក្កយបត្រ {{product_name}} ({{price_usd}})។',
      body_en: 'Please send your transfer slip for {{product_name}} ({{price_usd}}).',
      updated_at: '2026-12-25T00:00:00.000Z',
    },
  },
  settings: {
    confidence_threshold: 0.85,
    owner_telegram_id: '@shop_owner_kh',
    phnom_penh_fee_usd: 1.5,
    province_fee_usd: 2.5,
    free_over_usd: 120,
    updated_at: '2026-12-25T00:00:00.000Z',
  },
  channels: [
    {
      channel: 'Messenger',
      name: 'Messenger',
      webhook_path: '/webhooks/messenger',
      description: 'Messenger channel.',
      is_enabled: true,
    },
    {
      channel: 'Instagram',
      name: 'Instagram DM',
      webhook_path: '/webhooks/instagram',
      description: 'Instagram channel.',
      is_enabled: true,
    },
    {
      channel: 'Telegram',
      name: 'Telegram Bot',
      webhook_path: '/webhooks/telegram',
      description: 'Telegram channel.',
      is_enabled: true,
    },
  ],
};

const sampleThread: ConversationThreadDto = {
  id: 'lina',
  thread_id: 'thread_tg_1102',
  customer: 'Lina',
  channel: 'Telegram',
  input_type: 'Text',
  summary: 'Telegram · Sony WH-1000XM5',
  matched_sku: 'SONY-XM5-SLV',
  matched_display: 'Sony WH-1000XM5 ($329)',
  confidence: 0.72,
  status: 'Pending Owner',
  messages: [
    {
      id: 'm5',
      sender: 'customer',
      text: 'Do you still have Sony WH-1000XM5 Silver for tonight delivery?',
      timestamp: '10:04 PM',
      is_voice: false,
      voice_duration: null,
      is_photo: false,
      sku_card: null,
      pipeline_tag: null,
    },
  ],
  trace: [{ step: '1. message.in', detail: 'Deduplicated tg_55201 (Telegram)', tone: 'warning' }],
};

const sampleApproval: ApprovalTicketDto = {
  id: '408',
  customer: 'Lina',
  channel: 'Telegram',
  badge_text: '0.72 conf',
  confidence: 0.72,
  customer_summary: 'Sony WH-1000XM5 Silver — verify tonight delivery.',
  customer_message: 'Do you still have Sony WH-1000XM5 Silver for tonight delivery?',
  matched_sku: 'SONY-XM5-SLV',
  matched_label: 'Sony WH-1000XM5 (Silver)',
  matched_price: 329,
  stock_qty: 1,
  draft_reply: 'Hi Lina! Sony is in stock at $329.',
  status: 'pending',
  time_ago: '2m ago',
  is_khmer: false,
  resolved_note: null,
};

const sampleOrder: OrderRecordDto = {
  id: 'ORD-9042',
  customer: 'Sokha Chan',
  channel: 'Messenger',
  phone: '012 884 210',
  address: 'St. 271, Toul Tom Poung, Phnom Penh',
  sku: 'MX-MASTER-3',
  product: 'Logitech MX Master 3',
  qty: 1,
  stock_before: 4,
  delivery_fee: 1.5,
  delivery_label: '+$1.50 delivery',
  total: 100.5,
  bank: 'ABA Bank · KHQR',
  reference: 'ABA-9928410',
  ocr_confidence: 0.97,
  status: 'pending',
  stock_deducted: false,
};

const sampleWorkspace: WorkspaceSnapshotDto = {
  products: [mxProduct, sonyLowProduct, cableProduct],
  configuration: sampleConfiguration,
  synonyms: [],
  threads: [sampleThread],
  approvals: [sampleApproval],
  orders: [sampleOrder],
};

const sampleSimulation: SimulationResultDto = {
  matched_product: mxProduct,
  confidence: 0.96,
  routed_to: 'auto-reply',
  reply_text: 'Logitech MX Master 3 Mouse is in stock (4 left) at $109.00.',
  thread_id: 'sim-1',
  thread: { ...sampleThread, id: 'sim-1', status: 'Auto-Replied' },
  approval: null,
  deduplicated: false,
};

function createMockCatalogService(): CatalogService {
  return {
    listProducts: async () => [],
    getProductBySku: async () => null,
    upsertProduct: async () => {
      throw new Error('Not used in workflow tests.');
    },
    updateStock: async () => ({ status: 'not_found' }),
    deleteProducts: async () => ({ deleted_skus: [], blocked_skus: [] }),
  };
}

function createMockConfigurationService(): ConfigurationService {
  return {
    getTemplates: async () => sampleConfiguration.templates,
    updateTemplates: async () => sampleConfiguration.templates,
    getSettings: async () => sampleConfiguration.settings,
    updateSettings: async () => ({ status: 'not_found' }),
    getConfiguration: async () => sampleConfiguration,
    updateConfiguration: async () => ({
      status: 'updated',
      configuration: sampleConfiguration,
    }),
    listSynonyms: async () => [],
    createSynonym: async () => ({ status: 'product_not_found' }),
    deleteSynonym: async () => ({ status: 'not_found' }),
  };
}

function createMockWorkflowService(overrides: Partial<WorkflowService> = {}): WorkflowService {
  return {
    getWorkspace: vi.fn(async () => sampleWorkspace),
    listThreads: vi.fn(async () => [sampleThread]),
    getThread: vi.fn(async (id: string) => (id === sampleThread.id ? sampleThread : null)),
    getTelegramChatId: vi.fn(async () => null),
    deleteThread: vi.fn(async (id: string) => id === sampleThread.id),
    listApprovals: vi.fn(async () => [sampleApproval]),
    listOrders: vi.fn(async () => [sampleOrder]),
    sendManualReply: vi.fn(async (threadId: string) =>
      threadId === sampleThread.id
        ? ({ status: 'replied', thread: sampleThread } as const)
        : ({ status: 'not_found' } as const)
    ),
    approveTicket: vi.fn(async (ticketId: string) =>
      ticketId === sampleApproval.id
        ? ({
            status: 'resolved',
            approval: {
              ...sampleApproval,
              status: 'approved',
              badge_text: 'Approved',
              resolved_note: 'Sent via Telegram',
            },
            thread: { ...sampleThread, status: 'Owner Replied' },
            product: { ...sonyLowProduct, stock_qty: 1 },
          } as const)
        : ({ status: 'not_found' } as const)
    ),
    markTicketOutOfStock: vi.fn(async (ticketId: string) =>
      ticketId === sampleApproval.id
        ? ({
            status: 'resolved',
            approval: {
              ...sampleApproval,
              status: 'oos',
              badge_text: 'Out of Stock',
              stock_qty: 0,
              resolved_note: 'Marked Out of Stock',
            },
            thread: { ...sampleThread, status: 'Owner Replied' },
            product: { ...sonyLowProduct, stock_qty: 0 },
          } as const)
        : ({ status: 'not_found' } as const)
    ),
    confirmOrder: vi.fn(async (orderId: string) =>
      orderId === sampleOrder.id
        ? ({
            status: 'ok',
            order: { ...sampleOrder, status: 'paid', stock_deducted: true },
            product: { ...mxProduct, stock_qty: 3 },
            changed: true,
          } as const)
        : ({ status: 'not_found' } as const)
    ),
    dispatchOrder: vi.fn(async (orderId: string) =>
      orderId === sampleOrder.id
        ? ({
            status: 'ok',
            order: { ...sampleOrder, status: 'dispatched', stock_deducted: true },
            product: { ...mxProduct, stock_qty: 3 },
            changed: true,
          } as const)
        : ({ status: 'not_found' } as const)
    ),
    simulateWebhook: vi.fn(async () => ({ status: 'ok', result: sampleSimulation } as const)),
    ...overrides,
  };
}

function createWorkflowTestApp(overrides: Partial<WorkflowService> = {}) {
  return createApp({
    checkDatabase: vi.fn(async () => {}),
    catalogService: createMockCatalogService(),
    configurationService: createMockConfigurationService(),
    workflowService: createMockWorkflowService(overrides),
    webOrigin: 'http://localhost:3000',
    writeToken: TEST_WRITE_TOKEN,
  });
}

function api(app: ReturnType<typeof createApp>) {
  const withKey = (method: 'get' | 'post', url: string) =>
    request(app)[method](url).set('X-API-Key', TEST_WRITE_TOKEN);
  return {
    get: (url: string) => withKey('get', url),
    post: (url: string) => withKey('post', url),
  };
}

const validTemplates = {
  instock: { kh: '{{product_name}} ({{stock_qty}}) {{price_usd}} {{delivery_note}}', en: 'In stock' },
  oos: { kh: 'អស់ស្តុក {{product_name}}', en: 'Out of stock {{product_name}}' },
};

describe('workflow domain helpers', () => {
  it('interpolates the four supported variables and falls back for an empty delivery note', () => {
    expect(
      interpolateTemplate('{{product_name}} x{{stock_qty}} {{price_usd}} {{delivery_note}}', {
        name: 'Test Item',
        qty: 3,
        price: 12.5,
        deliveryNote: '',
      }, 1.5)
    ).toBe('Test Item x3 $12.50 Same-day Phnom Penh ($1.50)');
  });

  it('matches synonyms first, then SKU, two name tokens, one name token, then fallback', () => {
    const synonyms = [
      {
        id: 'syn-1',
        label: 'ម៉ៅឥតខ្សែ / wireless mouse',
        phrases: ['ម៉ៅឥតខ្សែ', 'wireless mouse'],
        sku: 'MX-MASTER-3',
        boost: 0.18,
      },
    ];

    expect(matchMessageToProduct('តម្លៃ wireless mouse?', [mxProduct], synonyms)).toMatchObject({
      confidence: 0.96,
      matchedRule: 'ម៉ៅឥតខ្សែ / wireless mouse',
    });
    expect(matchMessageToProduct('Do you have MX-MASTER-3?', [mxProduct], [])).toMatchObject({
      confidence: 0.96,
      matchedRule: 'MX-MASTER-3',
    });
    expect(matchMessageToProduct('Logitech Master?', [mxProduct], [])).toMatchObject({
      confidence: 0.91,
      product: mxProduct,
    });
    expect(matchMessageToProduct('Hello Master', [mxProduct], [])).toMatchObject({
      confidence: 0.74,
      product: mxProduct,
    });
    expect(matchMessageToProduct('Hello there', [mxProduct], [])).toEqual({ confidence: 0.58 });
    expect(matchMessageToProduct('   ', [mxProduct], [])).toEqual({ confidence: 0.42 });

    // Regression: whole-word matching + stop-words prevent absurd false matches.
    const hotChilli: CatalogProduct = {
      sku: 'SB-CHILLI',
      name: 'SB MyChip Hot Chilli Flavor 80g',
      specs: 'Snack',
      price_usd: 0.8,
      stock_qty: 99,
      delivery_note: 'Same-day Phnom Penh',
      image_url: null,
    };
    const projector: CatalogProduct = {
      sku: 'KON-TYS01',
      name: 'KONFULON ឧបករណ៍បញ្ចាំងស្លាយ រូប ភាពនិងវីឌីអូ ម៉ូឌែលTYS01',
      specs: 'Projector',
      price_usd: 59,
      stock_qty: 0,
      delivery_note: 'Same-day Phnom Penh',
      image_url: null,
    };
    expect(matchMessageToProduct('I want to see photos', [hotChilli], [])).toEqual({
      confidence: 0.58,
    });
    expect(matchMessageToProduct('Yes I want see it details like photo', [hotChilli], [])).toEqual({
      confidence: 0.58,
    });
    expect(
      matchMessageToProduct('ខ្ញុំចង់ឃើញរូបភាពរបស់ប្រេងឆា', [projector], [])
    ).toEqual({ confidence: 0.58 });
  });

  it('auto-replies only when matched, qty > 1, and confidence >= threshold (qty 2 still replies)', () => {
    const base = {
      products: [mxProduct],
      synonyms: [],
      templates: validTemplates,
      confidenceThreshold: 0.85,
      phnomPenhFee: 1.5,
    };
    expect(decideSimulation({ ...base, message: 'MX-MASTER-3' }).autoReply).toBe(true);

    const qtyTwo = { ...mxProduct, stock_qty: 2 };
    expect(
      decideSimulation({ ...base, products: [qtyTwo], message: 'MX-MASTER-3' }).autoReply
    ).toBe(true);

    const qtyOneHighConf = decideSimulation({
      ...base,
      products: [sonyLowProduct],
      message: 'SONY-XM5-SLV',
    });
    expect(qtyOneHighConf.autoReply).toBe(true);
    expect(qtyOneHighConf.routedTo).toBe('auto-reply');

    const lowConf = decideSimulation({
      ...base,
      products: [sonyLowProduct],
      message: 'sony',
    });
    expect(lowConf.autoReply).toBe(false);
    expect(lowConf.routedTo).toBe('ask-owner');
    expect(lowConf.replyText).toContain('(1 left) at $329.00');
  });

  describe('intent-specific replies', () => {
    const product = { ...sonyLowProduct, image_url: 'https://example.com/sony.jpg' };
    const base = {
      products: [product],
      synonyms: [],
      templates: validTemplates,
      confidenceThreshold: 0.85,
      phnomPenhFee: 1.5,
    };
    const match = { product, confidence: 0.94, source: 'ai' as const, suggestedReply: 'Wrong price: $12.' };

    it('answers a Khmer follow-up with the live price and attaches the reference photo', () => {
      const decision = decideSimulation({
        ...base,
        message: 'អាហ្នឹងតម្លៃប៉ុន្មាន?',
        matchOverride: { ...match, intent: 'price_check', sendImage: false },
      });
      expect(decision.replyText).toContain('តម្លៃ $329.00');
      expect(decision.replyText).not.toContain('$12.');
      expect(decision.productImageUrl).toBe(product.image_url);
    });

    it('holds checkout details with Khmer digits for owner ABA/KHQR approval', () => {
      const templatesWithPayment = {
        ...validTemplates,
        payment: {
          kh: 'សូមផ្ញើវិក្កយបត្រ ABA/KHQR ដើម្បីកក់ {{product_name}} ({{price_usd}})។',
          en: 'Send ABA/KHQR slip to confirm {{product_name}} ({{price_usd}}).',
        },
      };
      const decision = decideSimulation({
        ...base,
        templates: templatesWithPayment,
        message: 'ឈ្មោះ ដារ៉ា ទីតាំង សែនសុខ, ផ្លូវ២០០៤ លេខទូរសព្ទ ០១២៣៤៥៦៧៨',
        matchOverride: {
          ...match,
          intent: 'order_intent',
          suggestedReply: 'Shipping right away!',
        },
      });
      expect(decision.needsPaymentQrApproval).toBe(true);
      expect(decision.autoReply).toBe(false);
      expect(decision.routedTo).toBe('ask-owner');
      expect(decision.productImageUrl).toBeUndefined();
      expect(decision.replyText).toContain('ABA/KHQR');
      expect(decision.replyText).not.toContain('Shipping right away!');
      expect(decision.approvalDraftReply).toBe(
        'សូមផ្ញើវិក្កយបត្រ ABA/KHQR ដើម្បីកក់ Sony WH-1000XM5 (Silver) ($329.00)។'
      );

      const enDecision = decideSimulation({
        ...base,
        templates: templatesWithPayment,
        message: 'Name: Lina, Address: St 2004, Phone: 012345678',
        matchOverride: { ...match, intent: 'order_intent', readyForPaymentQr: true },
      });
      expect(enDecision.needsPaymentQrApproval).toBe(true);
      expect(enDecision.approvalDraftReply).toBe(
        'Send ABA/KHQR slip to confirm Sony WH-1000XM5 (Silver) ($329.00).'
      );

      const askingOnly = decideSimulation({
        ...base,
        templates: templatesWithPayment,
        message: 'I want to order this one',
        matchOverride: { ...match, intent: 'order_intent', readyForPaymentQr: false },
      });
      expect(askingOnly.needsPaymentQrApproval).toBe(false);
    });

    it('answers availability from live stock without changing the routing gate', () => {
      const decision = decideSimulation({
        ...base,
        message: 'Is that one in stock?',
        matchOverride: { ...match, product: { ...product, stock_qty: 0 }, intent: 'stock_check' },
      });
      expect(decision.replyText).toContain('currently out of stock');
      expect(decision.routedTo).toBe('ask-owner');
    });

    it('only attaches a requested photo when the match is confident', () => {
      const input = { ...base, message: 'Can I see it?', matchOverride: { ...match, intent: 'photo_request' as const, sendImage: true } };
      expect(decideSimulation(input).productImageUrl).toBe(product.image_url);
      const unsure = decideSimulation({ ...input, matchOverride: { ...input.matchOverride, confidence: 0.5 } });
      expect(unsure.replyText).toContain('Which item do you mean?');
      expect(unsure.productImageUrl).toBeUndefined();
    });
  });

  it('uses the OOS template for zero stock, Khmer script for Khmer messages, and fallback otherwise', () => {
    const oos = decideSimulation({
      message: 'CABLE-TRAY-BLK',
      products: [cableProduct],
      synonyms: [],
      templates: validTemplates,
      confidenceThreshold: 0.85,
      phnomPenhFee: 1.5,
    });
    expect(oos.autoReply).toBe(false);
    expect(oos.replyText).toBe('Out of stock Under-Desk Cable Tray');

    const khmer = decideSimulation({
      message: 'មាន MX-MASTER-3 ទេ?',
      products: [mxProduct],
      synonyms: [],
      templates: validTemplates,
      confidenceThreshold: 0.85,
      phnomPenhFee: 1.5,
    });
    expect(khmer.isKhmer).toBe(true);
    expect(khmer.replyText).toContain('Logitech MX Master 3 Mouse');

    const unmatched = decideSimulation({
      message: 'Do you sell bicycles?',
      products: [mxProduct],
      synonyms: [],
      templates: validTemplates,
      confidenceThreshold: 0.85,
      phnomPenhFee: 1.5,
    });
    expect(unmatched.autoReply).toBe(false);
    expect(unmatched.replyText).toContain('Which product or category are you looking for?');

    const khmerUnmatched = decideSimulation({
      message: 'បង ចុះអា កាស ហ្នឹង តម្លៃ ប៉ុន្មាន ដែរ បង',
      products: [mxProduct],
      synonyms: [],
      templates: validTemplates,
      confidenceThreshold: 0.85,
      phnomPenhFee: 1.5,
    });
    expect(khmerUnmatched.isKhmer).toBe(true);
    expect(khmerUnmatched.autoReply).toBe(false);
    expect(khmerUnmatched.replyText).toContain('សូមទោសបង!');

    const khmerLowConf = decideSimulation({
      message: 'តើមាន sony ទេ?',
      products: [sonyLowProduct],
      synonyms: [],
      templates: validTemplates,
      confidenceThreshold: 0.85,
      phnomPenhFee: 1.5,
    });
    expect(khmerLowConf.isKhmer).toBe(true);
    expect(khmerLowConf.autoReply).toBe(false);
    expect(khmerLowConf.replyText).toContain('ចង់ឱ្យខ្ញុំផ្ញើរូបភាព');

    expect(isKhmerMessage('Hello')).toBe(false);
    expect(isKhmerMessage('សួស្តី')).toBe(true);
  });
});

describe('GET /workspace', () => {
  it('returns products, configuration, synonyms, threads, approvals, and orders', async () => {
    const app = createWorkflowTestApp();

    const response = await request(app).get('/workspace');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: sampleWorkspace, error: null, meta: {} });
  });
});

describe('threads routes', () => {
  it('lists threads with a count meta', async () => {
    const app = createWorkflowTestApp();

    const response = await api(app).get('/threads');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([sampleThread]);
    expect(response.body.meta).toEqual({ count: 1 });
  });

  it('returns 404 thread_not_found for an unknown thread', async () => {
    const app = createWorkflowTestApp();

    const response = await api(app).get('/threads/missing');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('thread_not_found');
  });

  it('appends a manual owner reply and trims the text', async () => {
    const sendManualReply = vi.fn(async () => ({ status: 'replied', thread: sampleThread } as const));
    const app = createWorkflowTestApp({ sendManualReply });

    const response = await api(app)
      .post('/threads/lina/messages')
      .send({ text: '  Hello from the owner  ' });

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({ thread: sampleThread });
    expect(sendManualReply).toHaveBeenCalledWith('lina', 'Hello from the owner');
  });

  it('rejects empty manual replies and unknown threads', async () => {
    const app = createWorkflowTestApp();

    const empty = await api(app).post('/threads/lina/messages').send({ text: '   ' });
    const missing = await api(app).post('/threads/missing/messages').send({ text: 'Hi' });

    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('validation_error');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('thread_not_found');
  });
});

describe('approval routes', () => {
  it('lists approvals', async () => {
    const app = createWorkflowTestApp();

    const response = await api(app).get('/approvals');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([sampleApproval]);
  });

  it('approves a ticket with an edited reply and stock override', async () => {
    const approveTicket = vi.fn(async () => ({
      status: 'resolved',
      approval: { ...sampleApproval, status: 'approved' as const },
      thread: { ...sampleThread, status: 'Owner Replied' as const },
      product: mxProduct,
    } as const));
    const app = createWorkflowTestApp({ approveTicket });

    const response = await api(app)
      .post('/approvals/408/approve')
      .send({ edited_reply: '  Edited reply  ', stock_override: 3 });

    expect(response.status).toBe(200);
    expect(response.body.data.approval.status).toBe('approved');
    expect(approveTicket).toHaveBeenCalledWith('408', {
      edited_reply: 'Edited reply',
      stock_override: 3,
    });
  });

  it('maps not found and already resolved approvals to 404 and 409', async () => {
    const app = createWorkflowTestApp({
      approveTicket: vi.fn(async () => ({ status: 'already_resolved' } as const)),
      markTicketOutOfStock: vi.fn(async () => ({ status: 'already_resolved' } as const)),
    });

    const conflict = await api(app)
      .post('/approvals/408/approve')
      .send({ edited_reply: 'Edited', stock_override: 2 });
    const missing = await api(app).post('/approvals/408/oos');

    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('approval_already_resolved');
    expect(missing.status).toBe(409);
  });

  it('rejects invalid approval payloads with 400 validation_error', async () => {
    const approveTicket = vi.fn(async () => ({
      status: 'not_found' as const,
    }));
    const app = createWorkflowTestApp({ approveTicket });
    const invalidPayloads = [
      {},
      { edited_reply: '   ', stock_override: 1 },
      { edited_reply: 'Edited', stock_override: -1 },
      { edited_reply: 'Edited', stock_override: 1.5 },
      { edited_reply: 'Edited' },
      { edited_reply: 'Edited', stock_override: 1, extra: true },
    ];

    for (const payload of invalidPayloads) {
      const response = await api(app).post('/approvals/408/approve').send(payload);

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('validation_error');
    }
    expect(approveTicket).not.toHaveBeenCalled();
  });

  it('marks a ticket out of stock', async () => {
    const markTicketOutOfStock = vi.fn(async () => ({
      status: 'resolved',
      approval: { ...sampleApproval, status: 'oos' as const, stock_qty: 0 },
      thread: { ...sampleThread, status: 'Owner Replied' as const },
      product: { ...sonyLowProduct, stock_qty: 0 },
    } as const));
    const app = createWorkflowTestApp({ markTicketOutOfStock });

    const response = await api(app).post('/approvals/408/oos');

    expect(response.status).toBe(200);
    expect(response.body.data.approval.status).toBe('oos');
    expect(markTicketOutOfStock).toHaveBeenCalledWith('408');
  });
});

describe('order routes', () => {
  it('lists orders', async () => {
    const app = createWorkflowTestApp();

    const response = await api(app).get('/orders');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([sampleOrder]);
  });

  it('confirms payment and reports changed state', async () => {
    const app = createWorkflowTestApp();

    const response = await api(app).post('/orders/ORD-9042/confirm');

    expect(response.status).toBe(200);
    expect(response.body.data.order.status).toBe('paid');
    expect(response.body.data.changed).toBe(true);
  });

  it('returns 409 order_already_dispatched when confirming a dispatched order', async () => {
    const app = createWorkflowTestApp({
      confirmOrder: vi.fn(async () => ({ status: 'already_dispatched' } as const)),
    });

    const response = await api(app).post('/orders/ORD-9042/confirm');

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('order_already_dispatched');
  });

  it('returns 404 order_not_found for unknown orders on confirm and dispatch', async () => {
    const app = createWorkflowTestApp({
      confirmOrder: vi.fn(async () => ({ status: 'not_found' } as const)),
      dispatchOrder: vi.fn(async () => ({ status: 'not_found' } as const)),
    });

    const confirm = await api(app).post('/orders/NOPE/confirm');
    const dispatch = await api(app).post('/orders/NOPE/dispatch');

    expect(confirm.status).toBe(404);
    expect(confirm.body.error.code).toBe('order_not_found');
    expect(dispatch.status).toBe(404);
    expect(dispatch.body.error.code).toBe('order_not_found');
  });

  it('dispatches an order', async () => {
    const app = createWorkflowTestApp();

    const response = await api(app).post('/orders/ORD-9042/dispatch');

    expect(response.status).toBe(200);
    expect(response.body.data.order.status).toBe('dispatched');
  });
});

describe('webhook simulator routes', () => {
  const validPayload = {
    customer: 'Davin',
    channel: 'Messenger',
    input_type: 'Voice 0:09',
    message: 'មាន MX Master 3 អត់?',
  };

  it('returns the simulation result for a created thread', async () => {
    const simulateWebhook = vi.fn(async () => ({
      status: 'ok' as const,
      result: sampleSimulation,
    }));
    const app = createWorkflowTestApp({ simulateWebhook });

    const response = await api(app).post('/webhooks/simulate').send(validPayload);

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(sampleSimulation);
    expect(response.body.meta).toEqual({ deduplicated: false });
    expect(simulateWebhook).toHaveBeenCalledWith(validPayload);
  });

  it('flags duplicate message ids without creating a new result', async () => {
    const app = createWorkflowTestApp({
      simulateWebhook: vi.fn(async () => ({
        status: 'duplicate' as const,
        result: { ...sampleSimulation, deduplicated: true },
      })),
    });

    const response = await api(app)
      .post('/webhooks/simulate')
      .send({ ...validPayload, external_message_id: 'msg-123' });

    expect(response.status).toBe(200);
    expect(response.body.data.deduplicated).toBe(true);
    expect(response.body.meta).toEqual({ deduplicated: true });
  });

  it('returns 409 duplicate_unresolved when the duplicate has no recoverable thread', async () => {
    const app = createWorkflowTestApp({
      simulateWebhook: vi.fn(async () => ({ status: 'duplicate_unresolved' as const })),
    });

    const response = await api(app).post('/webhooks/simulate').send(validPayload);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('duplicate_unresolved');
  });

  it('rejects invalid simulator payloads with 400 validation_error', async () => {
    const simulateWebhook = vi.fn(async () => ({
      status: 'ok' as const,
      result: sampleSimulation,
    }));
    const app = createWorkflowTestApp({ simulateWebhook });
    const invalidPayloads = [
      {},
      { ...validPayload, customer: '   ' },
      { ...validPayload, channel: 'WhatsApp' },
      { ...validPayload, input_type: 'Video' },
      { ...validPayload, message: '   ' },
      { ...validPayload, external_message_id: '' },
      { ...validPayload, extra: true },
    ];

    for (const payload of invalidPayloads) {
      const response = await api(app).post('/webhooks/simulate').send(payload);

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('validation_error');
    }
    expect(simulateWebhook).not.toHaveBeenCalled();
  });

  it('requires X-API-Key on simulator writes', async () => {
    const app = createWorkflowTestApp();

    const response = await request(app).post('/webhooks/simulate').send(validPayload);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('unauthorized');
  });

  it('returns 501 for unimplemented real platform webhooks and 404 for unknown paths', async () => {
    const app = createWorkflowTestApp();

    const messenger = await api(app).post('/webhooks/messenger').send({});
    const unknown = await api(app).post('/webhooks/unknown').send({});

    expect(messenger.status).toBe(501);
    expect(messenger.body.error.code).toBe('webhook_not_implemented');
    expect(unknown.status).toBe(404);
  });

  it('deletes a thread via DELETE /threads/:id and returns 404 when missing', async () => {
    const app = createWorkflowTestApp();

    const okRes = await request(app)
      .delete(`/threads/${sampleThread.id}`)
      .set('X-API-Key', TEST_WRITE_TOKEN);
    expect(okRes.status).toBe(200);
    expect(okRes.body.data).toEqual({ id: sampleThread.id, deleted: true });

    const missingRes = await request(app)
      .delete('/threads/missing-thread')
      .set('X-API-Key', TEST_WRITE_TOKEN);
    expect(missingRes.status).toBe(404);
    expect(missingRes.body.error.code).toBe('thread_not_found');
  });
});
