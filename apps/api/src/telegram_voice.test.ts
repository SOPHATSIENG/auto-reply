import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import type { CatalogService } from './services/catalog_service';
import type { ConfigurationService, ConfigurationSnapshotDto } from './services/configuration_service';
import type { SimulationResultDto, WorkflowService } from './services/workflow_service';

const TEST_WRITE_TOKEN = 'test_write_token_0123456789abcdef';
const TEST_BOT_TOKEN = '9069852410:AAE_test_token_value_1234567890';
const TEST_WEBHOOK_SECRET = 'test_webhook_secret_value';
const TEST_GEMINI_KEY = 'test_gemini_key_0123456789abcdef';
const SAMPLE_UPDATED_AT = '2026-12-25T00:00:00.000Z';
const KHMER_TRANSCRIPT = 'តើអ្នកមានកណ្ដុរ MX Master 3 ទេ?';

const configuration: ConfigurationSnapshotDto = {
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

const autoReplyResult: SimulationResultDto = {
  matched_product: null,
  confidence: 0.91,
  routed_to: 'auto-reply',
  reply_text: 'Logitech MX Master 3 Mouse is in stock (4 left) at $109.00.',
  thread_id: 'sim-tg-voice-1',
  thread: {
    id: 'sim-tg-voice-1',
    thread_id: 'thread_tg_voice_1',
    customer: 'Lina',
    channel: 'Telegram',
    input_type: 'Voice 0:04',
    summary: 'Voice 0:04 · MX-MASTER-3',
    matched_sku: 'MX-MASTER-3',
    matched_display: 'Logitech MX Master 3 ($109)',
    confidence: 0.91,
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
      throw new Error('Not used in voice tests.');
    },
    updateStock: async () => ({ status: 'not_found' }),
    deleteProducts: async () => ({ deleted_skus: [], blocked_skus: [] }),
  };
}

function createMockConfigurationService(): ConfigurationService {
  return {
    getTemplates: async () => configuration.templates,
    updateTemplates: async () => configuration.templates,
    getSettings: async () => configuration.settings,
    updateSettings: async () => ({ status: 'not_found' }),
    getConfiguration: async () => configuration,
    updateConfiguration: async () => ({ status: 'updated', configuration }),
    listSynonyms: async () => [],
    createSynonym: async () => ({ status: 'product_not_found' }),
    deleteSynonym: async () => ({ status: 'not_found' }),
  };
}

function createMockWorkflowService(overrides: Partial<WorkflowService> = {}): WorkflowService {
  return {
    getWorkspace: vi.fn(async () => ({
      products: [],
      configuration,
      synonyms: [],
      threads: [],
      approvals: [],
      orders: [],
    })),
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

interface FakeRoutes {
  getFile?: () => Response;
  download?: () => Response;
  transcribe?: () => Response;
  sendMessage?: () => Response;
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

function audioResponse(bytes: Uint8Array): Response {
  return {
    ok: true,
    status: 200,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  } as unknown as Response;
}

/** Routes each fetch call by URL so one mock can serve Telegram, the audio file and Gemini. */
function stubVoiceFetch(routes: FakeRoutes = {}) {
  const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
    if (url.includes('/getFile')) {
      return (routes.getFile ?? (() => jsonResponse({ ok: true, result: { file_path: 'voice/file_1.oga' } })))();
    }
    if (url.includes('/file/bot')) {
      return (routes.download ?? (() => audioResponse(new Uint8Array([1, 2, 3, 4]))))();
    }
    if (url.includes(':generateContent')) {
      return (
        routes.transcribe ??
        (() => jsonResponse({ candidates: [{ content: { parts: [{ text: ` ${KHMER_TRANSCRIPT} ` }] } }] }))
      )();
    }
    if (url.includes('/sendMessage')) {
      return (routes.sendMessage ?? (() => jsonResponse({ ok: true, result: { message_id: 9100 } })))();
    }
    throw new Error(`Unexpected fetch URL in voice test: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function createVoiceApp(
  workflowOverrides: Partial<WorkflowService> = {},
  transcription: { geminiApiKey?: string } = { geminiApiKey: TEST_GEMINI_KEY }
) {
  const workflowService = createMockWorkflowService(workflowOverrides);
  return {
    app: createApp({
      checkDatabase: vi.fn(async () => {}),
      catalogService: createMockCatalogService(),
      configurationService: createMockConfigurationService(),
      workflowService,
      webOrigin: 'http://localhost:3000',
      writeToken: TEST_WRITE_TOKEN,
      telegram: {
        botToken: TEST_BOT_TOKEN,
        webhookSecret: TEST_WEBHOOK_SECRET,
        transcription,
      },
    }),
    workflowService,
  };
}

const voiceUpdate = {
  update_id: 8001,
  message: {
    message_id: 51,
    date: 1_766_000_000,
    chat: { id: 555001 },
    from: { first_name: 'Lina', last_name: 'Sok', is_bot: false },
    voice: { file_id: 'AwACAgADAgADvoice', duration: 4, mime_type: 'audio/ogg' },
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('POST /webhooks/telegram voice notes', () => {
  it('transcribes a Khmer voice note and sends the auto-reply', async () => {
    const fetchMock = stubVoiceFetch();
    const { app, workflowService } = createVoiceApp();

    const response = await request(app)
      .post('/webhooks/telegram')
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
      .send(voiceUpdate);

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('replied');
    expect(response.body.meta.reply_sent).toBe(true);

    expect(workflowService.simulateWebhook).toHaveBeenCalledWith({
      customer: 'Lina Sok',
      channel: 'Telegram',
      input_type: 'Voice 0:04',
      message: KHMER_TRANSCRIPT,
      voice_duration: '0:04',
      external_message_id: 'tg:555001:51',
      external_thread_id: 'tg:555001',
    });

    const sendCall = fetchMock.mock.calls.find(([url]) => url.includes('/sendMessage'));
    expect(sendCall).toBeDefined();
    const body = JSON.parse(String(sendCall?.[1]?.body)) as { text: string };
    expect(body.text).toBe(autoReplyResult.reply_text);
  });

  it('sends the audio to Gemini with a Khmer-script instruction', async () => {
    const fetchMock = stubVoiceFetch();
    const { app } = createVoiceApp();

    await request(app)
      .post('/webhooks/telegram')
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
      .send(voiceUpdate);

    const geminiCall = fetchMock.mock.calls.find(([url]) => url.includes(':generateContent'));
    expect(geminiCall).toBeDefined();
    const [url, init] = geminiCall as [string, RequestInit];
    expect(url).toContain('generativelanguage.googleapis.com');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(TEST_GEMINI_KEY);

    const payload = JSON.parse(String(init.body)) as {
      contents: { parts: { text?: string; inlineData?: { mimeType: string; data: string } }[] }[];
    };
    const parts = payload.contents[0]?.parts ?? [];
    const prompt = parts.find((part) => typeof part.text === 'string')?.text ?? '';
    const inline = parts.find((part) => part.inlineData !== undefined)?.inlineData;
    expect(prompt).toContain('Khmer script');
    expect(inline?.mimeType).toBe('audio/ogg');
    expect(inline?.data).toBe(Buffer.from([1, 2, 3, 4]).toString('base64'));
  });

  it('sends a holding reply when a voice note is escalated to the owner', async () => {
    const fetchMock = stubVoiceFetch();
    const { app, workflowService } = createVoiceApp({
      simulateWebhook: vi.fn(async () => ({
        status: 'ok',
        result: { ...autoReplyResult, routed_to: 'ask-owner' },
      }) as const),
    });

    const response = await request(app)
      .post('/webhooks/telegram')
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
      .send(voiceUpdate);

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('escalated');
    expect(response.body.meta.reply_sent).toBe(true);
    expect(workflowService.simulateWebhook).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.some(([url]) => url.includes('/sendMessage'))).toBe(true);
  });

  it('acknowledges a voice note without network calls when no transcription key is set', async () => {
    const fetchMock = stubVoiceFetch();
    const { app, workflowService } = createVoiceApp({}, {});

    const response = await request(app)
      .post('/webhooks/telegram')
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
      .send(voiceUpdate);

    expect(response.status).toBe(200);
    expect(response.body.data.reason).toBe('transcription_not_configured');
    expect(workflowService.simulateWebhook).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports a transcription failure without sending a wrong reply', async () => {
    stubVoiceFetch({ transcribe: () => jsonResponse({ error: { message: 'boom' } }, 500) });
    const { app, workflowService } = createVoiceApp();

    const response = await request(app)
      .post('/webhooks/telegram')
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
      .send(voiceUpdate);

    expect(response.status).toBe(200);
    expect(response.body.data.reason).toBe('voice_transcription_failed');
    expect(response.body.data.detail).toBe('http_500');
    expect(workflowService.simulateWebhook).not.toHaveBeenCalled();
    expect(JSON.stringify(response.body)).not.toContain(TEST_GEMINI_KEY);
  });

  it('stops when Telegram cannot serve the audio file', async () => {
    stubVoiceFetch({ getFile: () => jsonResponse({ ok: false, description: 'Bad Request' }, 400) });
    const { app, workflowService } = createVoiceApp();

    const response = await request(app)
      .post('/webhooks/telegram')
      .set('X-Telegram-Bot-Api-Secret-Token', TEST_WEBHOOK_SECRET)
      .send(voiceUpdate);

    expect(response.status).toBe(200);
    expect(response.body.data.reason).toBe('voice_download_failed');
    expect(workflowService.simulateWebhook).not.toHaveBeenCalled();
  });
});
