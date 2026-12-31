import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTelegramPollingRunner } from './services/telegram_polling_service';
import type { SimulationResultDto, WorkflowService, WorkspaceSnapshotDto } from './services/workflow_service';

const TEST_BOT_TOKEN = '9069852410:AAE_polling_test_token_123456789';
const SAMPLE_UPDATED_AT = '2026-12-30T00:00:00.000Z';

const emptyWorkspace: WorkspaceSnapshotDto = {
  products: [],
  configuration: {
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
  },
  synonyms: [],
  threads: [],
  approvals: [],
  orders: [],
};

const sampleResult: SimulationResultDto = {
  matched_product: null,
  confidence: 0.96,
  routed_to: 'auto-reply',
  reply_text: 'Logitech MX Master 3 is in stock.',
  thread_id: 'sim-poll-1',
  thread: {
    id: 'sim-poll-1',
    thread_id: 'tg:555001',
    customer: 'Dara',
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
    simulateWebhook: vi.fn(async () => ({ status: 'ok', result: sampleResult } as const)),
    ...overrides,
  };
}

function abortablePendingResponse(signal: AbortSignal | null | undefined): Promise<Response> {
  return new Promise((_resolve, reject) => {
    const abortError = new Error('aborted');
    if (signal?.aborted) {
      reject(abortError);
      return;
    }
    signal?.addEventListener('abort', () => reject(abortError), { once: true });
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('createTelegramPollingRunner', () => {
  it('deletes any stale webhook while keeping pending updates, advances offset, and sends replies', async () => {
    const workflowService = createMockWorkflowService();
    const seenOffsets: Array<number | undefined> = [];
    let getUpdatesCount = 0;

    let markSecondPoll!: () => void;
    const secondPollReached = new Promise<void>((resolve) => {
      markSecondPoll = resolve;
    });

    const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/deleteWebhook')) {
        expect(JSON.parse(String(init?.body))).toEqual({ drop_pending_updates: false });
        return new Response(JSON.stringify({ ok: true, result: true }), { status: 200 });
      }
      if (url.endsWith('/getUpdates')) {
        getUpdatesCount += 1;
        const body = JSON.parse(String(init?.body)) as { offset?: number };
        seenOffsets.push(body.offset);
        if (getUpdatesCount === 1) {
          return new Response(
            JSON.stringify({
              ok: true,
              result: [
                {
                  update_id: 100,
                  message: {
                    message_id: 10,
                    chat: { id: 555001 },
                    from: { first_name: 'Dara' },
                    text: 'Do you have MX Master 3?',
                  },
                },
              ],
            }),
            { status: 200 }
          );
        }
        markSecondPoll();
        return abortablePendingResponse(init?.signal);
      }
      if (url.endsWith('/sendChatAction')) {
        return new Response(JSON.stringify({ ok: true, result: true }), { status: 200 });
      }
      if (url.endsWith('/sendMessage')) {
        return new Response(JSON.stringify({ ok: true, result: { message_id: 777 } }), {
          status: 200,
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const runner = createTelegramPollingRunner({
      botToken: TEST_BOT_TOKEN,
      workflowService,
      pollTimeoutSeconds: 1,
      retryDelayMs: 5,
    });
    runner.start();
    await secondPollReached;
    await runner.stop();

    expect(seenOffsets).toEqual([undefined, 101]);
    expect(workflowService.simulateWebhook).toHaveBeenCalledWith({
      customer: 'Dara',
      channel: 'Telegram',
      input_type: 'Text',
      message: 'Do you have MX Master 3?',
      external_message_id: 'tg:555001:10',
      external_thread_id: 'tg:555001',
    });
    const chatActionCall = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/sendChatAction')
    );
    expect(chatActionCall).toBeDefined();
    expect(JSON.parse(String(chatActionCall?.[1]?.body))).toEqual({
      chat_id: 555001,
      action: 'typing',
    });
    const sendCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/sendMessage'));
    expect(sendCall).toBeDefined();
    expect(JSON.parse(String(sendCall?.[1]?.body))).toMatchObject({
      chat_id: 555001,
      text: sampleResult.reply_text,
    });
  });

  it('skips invalid updates and recovers from getUpdates errors without leaking the bot token', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const workflowService = createMockWorkflowService();
    let getUpdatesCount = 0;

    let markFinished!: () => void;
    const finished = new Promise<void>((resolve) => {
      markFinished = resolve;
    });

    const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/deleteWebhook')) {
        return new Response(JSON.stringify({ ok: true, result: true }), { status: 200 });
      }
      if (url.endsWith('/getUpdates')) {
        getUpdatesCount += 1;
        if (getUpdatesCount === 1) {
          return new Response(
            JSON.stringify({ ok: false, error_code: 500, description: 'Internal error' }),
            { status: 500 }
          );
        }
        if (getUpdatesCount === 2) {
          return new Response(
            JSON.stringify({
              ok: true,
              result: [{ update_id: 200, message: { bad: true } }],
            }),
            { status: 200 }
          );
        }
        markFinished();
        return abortablePendingResponse(init?.signal);
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const runner = createTelegramPollingRunner({
      botToken: TEST_BOT_TOKEN,
      workflowService,
      pollTimeoutSeconds: 1,
      retryDelayMs: 5,
    });
    runner.start();
    await finished;
    await runner.stop();

    expect(getUpdatesCount).toBe(3);
    expect(workflowService.simulateWebhook).not.toHaveBeenCalled();
    const logged = warnSpy.mock.calls.flat().join(' ');
    expect(logged).toContain('getUpdates failed');
    expect(logged).toContain('Skipped invalid update 200');
    expect(logged).not.toContain(TEST_BOT_TOKEN);
  });

  it('retries deleteWebhook once if startup delete fails before a 409 conflict', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const workflowService = createMockWorkflowService();
    let deleteCount = 0;
    let getUpdatesCount = 0;

    let markReady!: () => void;
    const ready = new Promise<void>((resolve) => {
      markReady = resolve;
    });

    const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/deleteWebhook')) {
        deleteCount += 1;
        if (deleteCount === 1) {
          return new Response(JSON.stringify({ ok: false, description: 'temporary' }), {
            status: 502,
          });
        }
        return new Response(JSON.stringify({ ok: true, result: true }), { status: 200 });
      }
      if (url.endsWith('/getUpdates')) {
        getUpdatesCount += 1;
        if (getUpdatesCount === 1) {
          return new Response(
            JSON.stringify({ ok: false, error_code: 409, description: 'webhook active' }),
            { status: 409 }
          );
        }
        markReady();
        return abortablePendingResponse(init?.signal);
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const runner = createTelegramPollingRunner({
      botToken: TEST_BOT_TOKEN,
      workflowService,
      pollTimeoutSeconds: 1,
      retryDelayMs: 5,
      conflictRetryDelayMs: 5,
    });
    runner.start();
    await ready;
    await runner.stop();

    expect(deleteCount).toBe(2);
    expect(getUpdatesCount).toBe(2);
  });

  it('prefetches multiple voice notes concurrently while keeping replies strictly ordered per chat', async () => {
    const processedOrder: string[] = [];
    const startedVoiceFiles: string[] = [];
    let releaseFirstTranscribe!: () => void;
    const firstTranscribeGate = new Promise<void>((resolve) => {
      releaseFirstTranscribe = resolve;
    });
    let bothStarted!: () => void;
    const bothVoicePrefetchesStarted = new Promise<void>((resolve) => {
      bothStarted = resolve;
    });
    let markSecondPoll!: () => void;
    const secondPollReached = new Promise<void>((resolve) => {
      markSecondPoll = resolve;
    });
    let markBothProcessed!: () => void;
    const bothProcessed = new Promise<void>((resolve) => {
      markBothProcessed = resolve;
    });
    let getUpdatesCount = 0;

    const workflowService = createMockWorkflowService({
      simulateWebhook: vi.fn(async (input) => {
        processedOrder.push(input.external_message_id ?? '');
        if (processedOrder.length === 2) {
          markBothProcessed();
        }
        return {
          status: 'ok' as const,
          result: { ...sampleResult, reply_text: `Reply to ${input.message}` },
        };
      }),
    });

    const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/deleteWebhook') || url.endsWith('/sendChatAction')) {
        return new Response(JSON.stringify({ ok: true, result: true }), { status: 200 });
      }
      if (url.endsWith('/getUpdates')) {
        getUpdatesCount += 1;
        if (getUpdatesCount === 1) {
          return new Response(
            JSON.stringify({
              ok: true,
              result: [
                {
                  update_id: 301,
                  message: {
                    message_id: 1,
                    chat: { id: 555001 },
                    from: { first_name: 'Dara' },
                    voice: { file_id: 'voice_1', duration: 2, mime_type: 'audio/ogg' },
                  },
                },
                {
                  update_id: 302,
                  message: {
                    message_id: 2,
                    chat: { id: 555001 },
                    from: { first_name: 'Dara' },
                    voice: { file_id: 'voice_2', duration: 3, mime_type: 'audio/ogg' },
                  },
                },
              ],
            }),
            { status: 200 }
          );
        }
        markSecondPoll();
        return abortablePendingResponse(init?.signal);
      }
      if (url.includes('/getFile')) {
        const isFirst = url.includes('voice_1');
        return new Response(
          JSON.stringify({ ok: true, result: { file_path: isFirst ? 'v1.oga' : 'v2.oga' } }),
          { status: 200 }
        );
      }
      if (url.includes('/file/bot')) {
        return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 });
      }
      if (url.includes(':generateContent')) {
        const rawBody = String(init?.body ?? '');
        const tag = startedVoiceFiles.length === 0 ? 'voice_1' : 'voice_2';
        startedVoiceFiles.push(tag);
        if (startedVoiceFiles.length === 2) {
          bothStarted();
          releaseFirstTranscribe();
        } else {
          await firstTranscribeGate;
        }
        expect(rawBody).not.toContain('thinkingBudget');
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: tag }] } }] }),
          { status: 200 }
        );
      }
      if (url.endsWith('/sendMessage')) {
        return new Response(JSON.stringify({ ok: true, result: { message_id: 888 } }), {
          status: 200,
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const runner = createTelegramPollingRunner({
      botToken: TEST_BOT_TOKEN,
      workflowService,
      transcription: { geminiApiKey: 'test_gemini_key_0123456789abcdef' },
      pollTimeoutSeconds: 1,
      retryDelayMs: 5,
    });
    runner.start();
    await secondPollReached;
    await bothVoicePrefetchesStarted;
    await bothProcessed;
    await runner.stop();

    expect(startedVoiceFiles).toEqual(['voice_1', 'voice_2']);
    expect(processedOrder).toEqual(['tg:555001:1', 'tg:555001:2']);
  });

  it('uses single-pass audio matching when audioMatcher and loadMatchContext are provided', async () => {
    let geminiCalls = 0;
    let markProcessed!: () => void;
    const processed = new Promise<void>((resolve) => {
      markProcessed = resolve;
    });
    let getUpdatesCount = 0;
    const product = {
      sku: 'EDIFIER-S880',
      name: 'Edifier S880DB Bookshelf',
      specs: 'Active speakers',
      price_usd: 249,
      stock_qty: 3,
      delivery_note: 'Same-day Phnom Penh',
      image_url: null,
    };

    const simulateWebhook = vi.fn(async () => {
      markProcessed();
      return { status: 'ok' as const, result: sampleResult };
    });

    const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/deleteWebhook') || url.endsWith('/sendChatAction')) {
        return new Response(JSON.stringify({ ok: true, result: true }), { status: 200 });
      }
      if (url.endsWith('/getUpdates')) {
        getUpdatesCount += 1;
        if (getUpdatesCount === 1) {
          return new Response(
            JSON.stringify({
              ok: true,
              result: [
                {
                  update_id: 401,
                  message: {
                    message_id: 7,
                    chat: { id: 555001 },
                    from: { first_name: 'Dara' },
                    voice: { file_id: 'voice_single', duration: 2, mime_type: 'audio/ogg' },
                  },
                },
              ],
            }),
            { status: 200 }
          );
        }
        return abortablePendingResponse(init?.signal);
      }
      if (url.includes('/getFile')) {
        return new Response(JSON.stringify({ ok: true, result: { file_path: 'single.oga' } }), {
          status: 200,
        });
      }
      if (url.includes('/file/bot')) {
        return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 });
      }
      if (url.includes(':generateContent')) {
        geminiCalls += 1;
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        transcript: 'មានបាសអត់បង?',
                        sku: 'EDIFIER-S880',
                        confidence: 0.98,
                        intent: 'stock_check',
                        send_image: false,
                        reason: 'Customer asked for speakers.',
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/sendMessage')) {
        return new Response(JSON.stringify({ ok: true, result: { message_id: 999 } }), {
          status: 200,
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const runner = createTelegramPollingRunner({
      botToken: TEST_BOT_TOKEN,
      workflowService: createMockWorkflowService({ simulateWebhook }),
      audioMatcher: { geminiApiKey: 'test_gemini_key_0123456789abcdef' },
      loadMatchContext: async () => ({
        products: [product],
        synonyms: [],
        recentMessages: [{ sender: 'customer', body: 'Hello' }],
      }),
      pollTimeoutSeconds: 1,
      retryDelayMs: 5,
    });
    runner.start();
    await processed;
    await runner.stop();

    expect(geminiCalls).toBe(1);
    expect(simulateWebhook).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'មានបាសអត់បង?',
        input_type: 'Voice 0:02',
        match_override: expect.objectContaining({
          product,
          confidence: 0.98,
          intent: 'stock_check',
          source: 'ai',
        }),
      })
    );
  });
});
