import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import type { CatalogService } from './services/catalog_service';
import type { ConfigurationService, ConfigurationSnapshotDto } from './services/configuration_service';
import type {
  SimulationResultDto,
  WorkflowService,
  WorkspaceSnapshotDto,
} from './services/workflow_service';

const TEST_WRITE_TOKEN = 'test_write_token_0123456789abcdef';
const TEST_BOT_TOKEN = '9069852410:AAE_test_token_value_1234567890';
const TEST_WEBHOOK_SECRET = 'test_webhook_secret_value';
const SAMPLE_UPDATED_AT = '2026-12-25T00:00:00.000Z';

const emptyConfiguration: ConfigurationSnapshotDto = {
  templates: {
    instock: { body_kh: '{{product_name}}', body_en: '{{product_name}}', updated_at: SAMPLE_UPDATED_AT },
    oos: { body_kh: '{{product_name}}', body_en: '{{product_name}}', updated_at: SAMPLE_UPDATED_AT },
    payment: { body_kh: '{{product_name}}', body_en: '{{product_name}}', updated_at: SAMPLE_UPDATED_AT },
  },
  settings: {
    confidence_threshold: 0.85,
    owner_telegram_id: '@shop_owner_kh',
    phnom_penh_fee_usd: 1.5,
    province_fee_usd: 2.5,
    free_over_usd: 120,
    updated_at: SAMPLE_UPDATED_AT,
  },
  channels: [],
};

const emptyWorkspace: WorkspaceSnapshotDto = {
  products: [],
  configuration: emptyConfiguration,
  synonyms: [],
  threads: [],
  approvals: [],
  orders: [],
};

const autoReplyResult: SimulationResultDto = {
  matched_product: null,
  confidence: 0.96,
  routed_to: 'auto-reply',
  reply_text: 'Logitech MX Master 3 Mouse is in stock (4 left) at $109.00.',
  thread_id: 'sim-tg-1',
  thread: {
    id: 'sim-tg-1',
    thread_id: 'thread_tg_1',
    customer: 'Lina',
    channel: 'Telegram',
    input_type: 'Text',
    summary: 'Text · MX-MASTER-3',
    matched_sku: 'MX-MASTER-3',
    matched_display: 'Logitech MX Master 3 ($109)',
    confidence: 0.96,
    status: 'Auto-Replied',
    messages: [],
    trace: [],
  },
  approval: null,
  deduplicated: false,
};

function createMockCatalogService(): CatalogService {
  return {
    listProducts: async () => [],
    getProductBySku: async () => null,
    upsertProduct: async () => {
      throw new Error('Not used in Telegram webhook tests.');
    },
    updateStock: async () => ({ status: 'not_found' }),
    deleteProducts: async () => ({ deleted_skus: [], blocked_skus: [] }),
  };
}

function createMockConfigurationService(): ConfigurationService {
  return {
    getTemplates: async () => emptyConfiguration.templates,
    updateTemplates: async () => emptyConfiguration.templates,
    getSettings: async () => emptyConfiguration.settings,
    updateSettings: async () => ({ status: 'not_found' }),
    getConfiguration: async () => emptyConfiguration,
    updateConfiguration: async () => ({ status: 'updated', configuration: emptyConfiguration }),
    listSynonyms: async () => [],
    createSynonym: async () => ({ status: 'product_not_found' }),
    deleteSynonym: async () => ({ status: 'not_found' }),
  };
}

function createMockWorkflowService(overrides: Partial<WorkflowService> = {}): WorkflowService {
  return {
    getWorkspace: vi.fn(async () => emptyWorkspace),
    listThreads: vi.fn(async () => []),
    getThread: vi.fn(async () => null),
    getTelegramChatId: vi.fn(async () => null),
    deleteThread: vi.fn(async () => false),
    listApprovals: vi.fn(async () => []),
    listOrders: vi.fn(async () => []),
    sendManualReply: vi.fn(async () => ({ status: 'not_found' } as const)),
    approveTicket: vi.fn(async () => ({ status: 'not_found' } as const)),
    markTicketOutOfStock: vi.fn(async () => ({ status: 'not_found' } as const)),
    confirmOrder: vi.fn(async () => ({ status: 'not_found' } as const)),
    dispatchOrder: vi.fn(async () => ({ status: 'not_found' } as const)),
    simulateWebhook: vi.fn(async () => ({ status: 'ok', result: autoReplyResult } as const)),
    ...overrides,
  };
}

function createTelegramApp(
  workflowOverrides: Partial<WorkflowService> = {},
  telegram: { botToken?: string; webhookSecret?: string } = {
    botToken: TEST_BOT_TOKEN,
    webhookSecret: TEST_WEBHOOK_SECRET,
  },
  paymentQrImagePath?: string
) {
  return createApp({
    checkDatabase: vi.fn(async () => {}),
    catalogService: createMockCatalogService(),
    configurationService: createMockConfigurationService(),
    workflowService: createMockWorkflowService(workflowOverrides),
    webOrigin: 'http://localhost:3000',
    writeToken: TEST_WRITE_TOKEN,
    telegram,
    ...(paymentQrImagePath ? { paymentQrImagePath } : {}),
  });
}

const textUpdate = {
  update_id: 7001,
  message: {
    message_id: 42,
    date: 1_766_000_000,
    chat: { id: 555001 },
    from: { first_name: 'Lina', last_name: 'Sok', is_bot: false },
    text: 'Do you have the MX Master 3?',
  },
};

function stubTelegramFetch(response: unknown, ok = true) {
  const fetchMock = vi.fn(async () => ({
    ok,
    status: ok ? 200 : 400,
    json: async () => response,
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('POST /webhooks/telegram', () => {
  it('returns 503 when the bot token or secret is not configured', async () => {
    const app = createTelegramApp({}, {});

    const response = await request(app)
      .post('/webhooks/telegram')
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
      .send(textUpdate);

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('telegram_not_configured');
  });

  it('rejects a missing or wrong secret without the shared API key', async () => {
    const app = createTelegramApp();

    const missing = await request(app).post('/webhooks/telegram').send(textUpdate);
    const wrong = await request(app)
      .post('/webhooks/telegram')
      .set('X-Telegram-Bot-Api-Secret-Token', 'not-the-secret')
      .send(textUpdate);

    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe('invalid_webhook_secret');
    expect(wrong.status).toBe(401);
  });

  it('records a text message and sends the auto-reply through the Bot API', async () => {
    const workflowService = createMockWorkflowService();
    const fetchMock = stubTelegramFetch({ ok: true, result: { message_id: 9001 } });
    const app = createTelegramApp({ simulateWebhook: workflowService.simulateWebhook });

    const response = await request(app)
      .post('/webhooks/telegram')
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
      .send(textUpdate);

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('replied');
    expect(response.body.data.telegram_message_id).toBe(9001);
    expect(response.body.meta.reply_sent).toBe(true);

    expect(workflowService.simulateWebhook).toHaveBeenCalledWith({
      customer: 'Lina Sok',
      channel: 'Telegram',
      input_type: 'Text',
      message: 'Do you have the MX Master 3?',
      external_message_id: 'tg:555001:42',
      external_thread_id: 'tg:555001',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://api.telegram.org/bot${TEST_BOT_TOKEN}/sendMessage`);
    const body = JSON.parse(init.body as string) as { chat_id: number; text: string };
    expect(body.chat_id).toBe(555001);
    expect(body.text).toBe(autoReplyResult.reply_text);
  });

  it('sends a holding reply when the message is escalated to the owner', async () => {
    const fetchMock = stubTelegramFetch({ ok: true, result: { message_id: 9010 } });
    const app = createTelegramApp({
      simulateWebhook: vi.fn(async () => ({
        status: 'ok',
        result: { ...autoReplyResult, routed_to: 'ask-owner' },
      }) as const),
    });

    const response = await request(app)
      .post('/webhooks/telegram')
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
      .send(textUpdate);

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('escalated');
    expect(response.body.data.telegram_message_id).toBe(9010);
    expect(response.body.meta.reply_sent).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const firstCall = fetchMock.mock.calls.at(0) as readonly unknown[] | undefined;
    const init = firstCall?.[1] as RequestInit | undefined;
    expect(JSON.parse(String(init?.body))).toMatchObject({
      chat_id: 555001,
      text: autoReplyResult.reply_text,
    });
  });

  it('acknowledges a duplicate update without sending a second reply', async () => {
    const fetchMock = stubTelegramFetch({ ok: true, result: { message_id: 1 } });
    const app = createTelegramApp({
      simulateWebhook: vi.fn(async () => ({
        status: 'duplicate',
        result: { ...autoReplyResult, deduplicated: true },
      }) as const),
    });

    const response = await request(app)
      .post('/webhooks/telegram')
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
      .send(textUpdate);

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('duplicate');
    expect(response.body.meta.deduplicated).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports a Bot API failure without leaking the bot token', async () => {
    stubTelegramFetch({ ok: false, description: 'Bad Request: chat not found' }, false);
    const app = createTelegramApp();

    const response = await request(app)
      .post('/webhooks/telegram')
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
      .send(textUpdate);

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('reply_failed');
    expect(response.body.meta.reply_sent).toBe(false);
    expect(JSON.stringify(response.body)).not.toContain(TEST_BOT_TOKEN);
  });

  it('ignores non-text updates so Telegram stops retrying', async () => {
    const workflowService = createMockWorkflowService();
    const app = createTelegramApp({ simulateWebhook: workflowService.simulateWebhook });

    const response = await request(app)
      .post('/webhooks/telegram')
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
      .send({
        update_id: 7002,
        message: { message_id: 43, chat: { id: 555001 }, from: { first_name: 'Lina' }, photo: [] },
      });

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('ignored');
    expect(workflowService.simulateWebhook).not.toHaveBeenCalled();
  });

  it('passes a deterministic external_thread_id so one Telegram user stays in one thread', async () => {
    stubTelegramFetch({ ok: true, result: { message_id: 901 } });
    const simulateWebhook = vi.fn(async () => ({ status: 'ok', result: autoReplyResult }) as const);
    const app = createTelegramApp({ simulateWebhook });

    const response = await request(app)
      .post('/webhooks/telegram')
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
      .send(textUpdate);

    expect(response.status).toBe(200);
    expect(simulateWebhook).toHaveBeenCalledWith(
      expect.objectContaining({
        external_message_id: 'tg:555001:42',
        external_thread_id: 'tg:555001',
      })
    );
  });

  it('sends approved Telegram replies via the Bot API', async () => {
    const fetchMock = stubTelegramFetch({ ok: true, result: { message_id: 902 } });
    const approvedTicket = {
      id: 'apr-1',
      customer: 'Lina',
      channel: 'Telegram' as const,
      badge_text: 'Approved',
      confidence: 0.74,
      customer_summary: 'Sony XM5',
      customer_message: 'Do you have Sony XM5?',
      matched_sku: 'SONY-XM5-SLV',
      matched_label: 'Sony WH-1000XM5 (Silver)',
      matched_price: 329,
      stock_qty: 1,
      draft_reply: 'Sony WH-1000XM5 (Silver) is ready for pickup.',
      status: 'approved' as const,
      time_ago: 'Just now',
      is_khmer: false,
      resolved_note: 'Sent via Telegram',
    };
    const app = createTelegramApp({
      approveTicket: vi.fn(async () => ({
        status: 'resolved' as const,
        approval: approvedTicket,
        thread: { ...autoReplyResult.thread, status: 'Owner Replied' as const },
        product: null,
      })),
      getTelegramChatId: vi.fn(async () => '555001'),
    });

    const response = await request(app)
      .post('/approvals/apr-1/approve')
      .set('X-API-Key', TEST_WRITE_TOKEN)
      .send({
        edited_reply: 'Sony WH-1000XM5 (Silver) is ready for pickup.',
        stock_override: 1,
      });

    expect(response.status).toBe(200);
    expect(response.body.meta.reply_sent).toBe(true);
    expect(response.body.meta.telegram_message_id).toBe(902);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const firstCall = fetchMock.mock.calls.at(0) as readonly unknown[] | undefined;
    const init = firstCall?.[1] as RequestInit | undefined;
    expect(JSON.parse(String(init?.body))).toMatchObject({
      chat_id: '555001',
      text: 'Sony WH-1000XM5 (Silver) is ready for pickup.',
    });
  });

  it('sends out-of-stock Telegram replies via the Bot API', async () => {
    const fetchMock = stubTelegramFetch({ ok: true, result: { message_id: 903 } });
    const app = createTelegramApp({
      markTicketOutOfStock: vi.fn(async () => ({
        status: 'resolved' as const,
        approval: {
          id: 'apr-2',
          customer: 'Lina',
          channel: 'Telegram' as const,
          badge_text: 'Out of Stock',
          confidence: 0.91,
          customer_summary: 'Sony XM5',
          customer_message: 'Sony XM5?',
          matched_sku: 'SONY-XM5-SLV',
          matched_label: 'Sony WH-1000XM5 (Silver)',
          matched_price: 329,
          stock_qty: 0,
          draft_reply: 'Sorry, Sony WH-1000XM5 (Silver) is out of stock.',
          status: 'oos' as const,
          time_ago: 'Just now',
          is_khmer: false,
          resolved_note: 'Marked Out of Stock',
        },
        thread: { ...autoReplyResult.thread, status: 'Owner Replied' as const },
        product: null,
      })),
      getTelegramChatId: vi.fn(async () => '555001'),
    });

    const response = await request(app)
      .post('/approvals/apr-2/oos')
      .set('X-API-Key', TEST_WRITE_TOKEN);

    expect(response.status).toBe(200);
    expect(response.body.meta.reply_sent).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const firstCall = fetchMock.mock.calls.at(0) as readonly unknown[] | undefined;
    const init = firstCall?.[1] as RequestInit | undefined;
    expect(JSON.parse(String(init?.body))).toMatchObject({
      chat_id: '555001',
      text: 'Sorry, Sony WH-1000XM5 (Silver) is out of stock.',
    });
  });

  it('sends manual inbox replies to Telegram and keeps DB success when Bot API fails', async () => {
    stubTelegramFetch({ ok: false, description: 'Forbidden: bot was blocked by the user' }, false);
    const app = createTelegramApp({
      sendManualReply: vi.fn(async () => ({
        status: 'replied' as const,
        thread: { ...autoReplyResult.thread, status: 'Owner Replied' as const },
      })),
      getTelegramChatId: vi.fn(async () => '555001'),
    });

    const response = await request(app)
      .post('/threads/sim-tg-1/messages')
      .set('X-API-Key', TEST_WRITE_TOKEN)
      .send({ text: 'Yes, we can deliver today!' });

    expect(response.status).toBe(200);
    expect(response.body.meta.reply_sent).toBe(false);
    expect(response.body.meta.reply_error).toContain('Forbidden');
    expect(JSON.stringify(response.body)).not.toContain(TEST_BOT_TOKEN);
  });

  const photoProduct = {
    sku: 'EDIFIER-S880',
    name: 'Edifier S880DB Bookshelf',
    specs: 'Active speakers',
    price_usd: 249,
    stock_qty: 3,
    delivery_note: 'Next-day province shipping',
    image_url: 'https://example.com/edifier.jpg',
  };

  it.each([true, false])('sends a photo only when requested by the workflow (%s)', async (sendImage) => {
    const fetchMock = stubTelegramFetch({ ok: true, result: { message_id: 950 } });
    const outcome = {
      status: 'ok' as const,
      ...(sendImage ? { productImageUrl: photoProduct.image_url } : {}),
      result: { ...autoReplyResult, matched_product: photoProduct },
    };
    const app = createTelegramApp({ simulateWebhook: vi.fn(async () => outcome) });

    const response = await request(app)
      .post('/webhooks/telegram')
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
      .send(textUpdate);

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('replied');
    expect(response.body.meta.reply_sent).toBe(true);
    expect(response.body.meta.photo_sent).toBe(sendImage ? true : undefined);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const firstCall = fetchMock.mock.calls.at(0) as readonly unknown[] | undefined;
    expect(String(firstCall?.[0])).toContain(sendImage ? '/sendPhoto' : '/sendMessage');
    const init = firstCall?.[1] as RequestInit | undefined;
    const expectedBody = sendImage
      ? { photo: photoProduct.image_url, caption: autoReplyResult.reply_text }
      : { text: autoReplyResult.reply_text };
    expect(JSON.parse(String(init?.body))).toMatchObject({ chat_id: 555001, ...expectedBody });
  });

  it('falls back to /sendMessage when /sendPhoto fails', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: false, description: 'wrong file identifier' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, result: { message_id: 951 } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    const product = { ...photoProduct, image_url: 'https://example.com/broken.jpg' };
    const outcome = {
      status: 'ok' as const,
      productImageUrl: product.image_url,
      result: { ...autoReplyResult, matched_product: product },
    };
    const app = createTelegramApp({ simulateWebhook: vi.fn(async () => outcome) });

    const response = await request(app)
      .post('/webhooks/telegram')
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
      .send(textUpdate);

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('replied');
    expect(response.body.meta.reply_sent).toBe(true);
    expect(response.body.meta.photo_sent).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String((fetchMock.mock.calls.at(0) as readonly unknown[])?.[0])).toContain('/sendPhoto');
    const fallbackCall = fetchMock.mock.calls.at(1) as readonly unknown[] | undefined;
    expect(String(fallbackCall?.[0])).toContain('/sendMessage');
    expect(JSON.parse(String((fallbackCall?.[1] as RequestInit | undefined)?.body))).toMatchObject({
      text: expect.stringContaining('I couldn’t send the photo right now.'),
    });
  });

  it('sends the payment QR image instead of the product photo when approving an ABA / KHQR ticket', async () => {
    const qrUrl = 'https://example.com/shop-qr.png';
    const fetchMock = stubTelegramFetch({ ok: true, result: { message_id: 960 } });
    const app = createTelegramApp(
      {
        approveTicket: vi.fn(async () => ({
          status: 'resolved' as const,
          previous_badge_text: 'ABA / KHQR',
          approval: {
            id: 'apr-qr-1',
            customer: 'Lina',
            channel: 'Telegram' as const,
            badge_text: 'Approved',
            confidence: 0.95,
            customer_summary: 'Order details received · Send ABA/KHQR',
            customer_message: 'Name: Lina, Address: St 1, Phone: 012345678',
            matched_sku: photoProduct.sku,
            matched_label: photoProduct.name,
            matched_price: photoProduct.price_usd,
            stock_qty: photoProduct.stock_qty,
            draft_reply: 'Please scan ABA/KHQR and send your slip.',
            status: 'approved' as const,
            time_ago: 'Just now',
            is_khmer: false,
            resolved_note: 'Sent via Telegram',
          },
          thread: { ...autoReplyResult.thread, status: 'Owner Replied' as const },
          product: photoProduct,
        })),
        getTelegramChatId: vi.fn(async () => '555001'),
      },
      undefined,
      qrUrl
    );

    const response = await request(app)
      .post('/approvals/apr-qr-1/approve')
      .set('X-API-Key', TEST_WRITE_TOKEN)
      .send({
        edited_reply: 'Please scan ABA/KHQR and send your slip.',
        stock_override: 3,
      });

    expect(response.status).toBe(200);
    expect(response.body.meta.photo_sent).toBe(true);
    const firstCall = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(firstCall[0]).toContain('/sendPhoto');
    expect(JSON.parse(String(firstCall[1].body))).toMatchObject({
      chat_id: '555001',
      photo: qrUrl,
      caption: 'Please scan ABA/KHQR and send your slip.',
    });
  });

  it('sends text only (not product photo) when approving ABA / KHQR without PAYMENT_QR_IMAGE_PATH', async () => {
    const fetchMock = stubTelegramFetch({ ok: true, result: { message_id: 961 } });
    const app = createTelegramApp({
      approveTicket: vi.fn(async () => ({
        status: 'resolved' as const,
        previous_badge_text: 'ABA / KHQR',
        approval: {
          id: 'apr-qr-2',
          customer: 'Lina',
          channel: 'Telegram' as const,
          badge_text: 'Approved',
          confidence: 0.95,
          customer_summary: 'Order details received · Send ABA/KHQR',
          customer_message: 'Name: Lina, Address: St 1, Phone: 012345678',
          matched_sku: photoProduct.sku,
          matched_label: photoProduct.name,
          matched_price: photoProduct.price_usd,
          stock_qty: photoProduct.stock_qty,
          draft_reply: 'Please transfer via ABA/KHQR.',
          status: 'approved' as const,
          time_ago: 'Just now',
          is_khmer: false,
          resolved_note: 'Sent via Telegram',
        },
        thread: { ...autoReplyResult.thread, status: 'Owner Replied' as const },
        product: photoProduct,
      })),
      getTelegramChatId: vi.fn(async () => '555001'),
    });

    const response = await request(app)
      .post('/approvals/apr-qr-2/approve')
      .set('X-API-Key', TEST_WRITE_TOKEN)
      .send({
        edited_reply: 'Please transfer via ABA/KHQR.',
        stock_override: 3,
      });

    expect(response.status).toBe(200);
    expect(response.body.meta.reply_sent).toBe(true);
    const firstCall = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(firstCall[0]).toContain('/sendMessage');
  });

  it('sends a pasted image_data_url via multipart /sendPhoto and rejects SVG data URLs', async () => {
    const pngDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const fetchMock = stubTelegramFetch({ ok: true, result: { message_id: 970 } });
    const app = createTelegramApp({
      approveTicket: vi.fn(async () => ({
        status: 'resolved' as const,
        previous_badge_text: 'ABA / KHQR',
        approval: {
          id: 'apr-qr-3',
          customer: 'Lina',
          channel: 'Telegram' as const,
          badge_text: 'Approved',
          confidence: 0.95,
          customer_summary: 'Order details received · Send ABA/KHQR',
          customer_message: 'How to pay?',
          matched_sku: photoProduct.sku,
          matched_label: photoProduct.name,
          matched_price: photoProduct.price_usd,
          stock_qty: photoProduct.stock_qty,
          draft_reply: 'Please scan this QR to pay.',
          status: 'approved' as const,
          time_ago: 'Just now',
          is_khmer: false,
          resolved_note: 'Sent via Telegram',
        },
        thread: { ...autoReplyResult.thread, status: 'Owner Replied' as const },
        product: photoProduct,
      })),
      getTelegramChatId: vi.fn(async () => '555001'),
    });

    const rejected = await request(app)
      .post('/approvals/apr-qr-3/approve')
      .set('X-API-Key', TEST_WRITE_TOKEN)
      .send({
        edited_reply: 'Please scan this QR to pay.',
        stock_override: 3,
        image_data_url: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      });
    expect(rejected.status).toBe(400);
    expect(rejected.body.error.code).toBe('validation_error');

    const ok = await request(app)
      .post('/approvals/apr-qr-3/approve')
      .set('X-API-Key', TEST_WRITE_TOKEN)
      .send({
        edited_reply: 'Please scan this QR to pay.',
        stock_override: 3,
        image_data_url: pngDataUrl,
      });
    expect(ok.status).toBe(200);
    expect(ok.body.meta.photo_sent).toBe(true);
    const firstCall = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(firstCall[0]).toContain('/sendPhoto');
    expect(firstCall[1].body).toBeInstanceOf(FormData);
    const form = firstCall[1].body as FormData;
    expect(form.get('chat_id')).toBe('555001');
    expect(form.get('caption')).toBe('Please scan this QR to pay.');
    expect(form.get('photo')).toBeInstanceOf(Blob);
  });
});
