import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  analyzeAudioMessageWithAi,
  analyzeMessageWithAi,
  isAiMatcherConfigured,
} from './services/ai_matcher_service';
import type { CatalogProduct } from './services/catalog_service';

const TEST_API_KEY = 'test_gemini_key_0123456789abcdef';

const sampleProducts: CatalogProduct[] = [
  {
    sku: 'DESK-140-PRO',
    name: 'Standing Desk 140cm',
    specs: 'Dual-motor frame, matte black',
    price_usd: 299,
    stock_qty: 7,
    delivery_note: 'Same-day Phnom Penh',
    image_url: null,
  },
  {
    sku: 'SONY-XM5-SLV',
    name: 'Sony WH-1000XM5 (Silver)',
    specs: 'ANC wireless headphones',
    price_usd: 329,
    stock_qty: 1,
    delivery_note: 'Same-day Phnom Penh',
    image_url: null,
  },
];

function mockGeminiJson(output: Record<string, unknown>, ok = true, status = 200) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(
      JSON.stringify(
        ok
          ? { candidates: [{ content: { parts: [{ text: JSON.stringify(output) }] } }] }
          : { error: { message: 'quota exceeded' } }
      ),
      { status, headers: { 'Content-Type': 'application/json' } }
    )
  );
}

describe('ai_matcher_service', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reports not configured when GEMINI_API_KEY is missing', async () => {
    expect(isAiMatcherConfigured({})).toBe(false);
    const result = await analyzeMessageWithAi({
      config: {},
      message: 'Do you have Sony XM5?',
      products: sampleProducts,
      synonyms: [],
    });
    expect(result).toEqual({ status: 'not_configured' });
  });

  it('does not offer stock for a different size from the Khmer voice transcript', async () => {
    const fetchMock = mockGeminiJson({
      sku: 'DESK-140-PRO',
      confidence: 0.72,
      intent: 'stock_check',
      reason: 'Customer asked for 160cm desk, closest item is 140cm.',
    });

    const result = await analyzeMessageWithAi({
      config: { geminiApiKey: TEST_API_KEY, model: 'gemini-2.5-flash' },
      message: 'បង នៅកន្លែងបងមានលក់តុប្រវែង 160 សង់ទីម៉ែត្រអត់បង',
      products: sampleProducts,
      synonyms: [],
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.status).toBe('ok');
    if (result.status === 'ok') {
      expect(result.match.sku).toBeNull();
      expect(result.match.intent).toBe('clarification');
      expect(result.match.reason).toContain('size differs');
    }
  });

  it('rejects a hallucinated SKU not present in the live catalog', async () => {
    mockGeminiJson({
      sku: 'FAKE-DESK-160',
      confidence: 0.95,
      intent: 'product_inquiry',
      reason: 'Guessed SKU.',
      suggested_reply: 'We have a 160cm desk for $199.',
    });

    const result = await analyzeMessageWithAi({
      config: { geminiApiKey: TEST_API_KEY },
      message: '160cm desk',
      products: sampleProducts,
      synonyms: [],
    });

    expect(result.status).toBe('ok');
    if (result.status === 'ok') {
      expect(result.match.sku).toBeNull();
      expect(result.match.confidence).toBeLessThanOrEqual(0.58);
      expect(result.match.reason).toContain('unknown SKU');
      expect(result.match.intent).toBe('clarification');
      expect(result.match.suggestedReply).toBeUndefined();
    }
  });

  it('sets sendImage when a contextual price question matches a product that has image_url', async () => {
    const productsWithImage = sampleProducts.map((item) =>
      item.sku === 'SONY-XM5-SLV' ? { ...item, image_url: 'https://example.com/xm5.jpg' } : item
    );
    mockGeminiJson({
      sku: 'SONY-XM5-SLV', confidence: 0.94, intent: 'price_check', send_image: false,
      reason: 'The customer asked how much the previously discussed headphones cost.',
    });
    const withImage = await analyzeMessageWithAi({
      config: { geminiApiKey: TEST_API_KEY },
      message: 'How much for that one?',
      products: productsWithImage,
      synonyms: [],
      recentMessages: [{ sender: 'customer', body: 'Do you have Sony XM5?' }],
    });
    expect(withImage).toMatchObject({
      status: 'ok', match: { sku: 'SONY-XM5-SLV', intent: 'price_check', sendImage: true },
    });

    mockGeminiJson({
      sku: 'SONY-XM5-SLV', confidence: 0.94, intent: 'price_check', send_image: false,
      reason: 'The customer asked how much the previously discussed headphones cost.',
    });
    const withoutImage = await analyzeMessageWithAi({
      config: { geminiApiKey: TEST_API_KEY },
      message: 'How much for that one?',
      products: sampleProducts,
      synonyms: [],
      recentMessages: [{ sender: 'customer', body: 'Do you have Sony XM5?' }],
    });
    expect(withoutImage).toMatchObject({
      status: 'ok', match: { sku: 'SONY-XM5-SLV', intent: 'price_check', sendImage: false },
    });
  });

  it('returns failed without leaking the API key when Gemini fails', async () => {
    mockGeminiJson({}, false, 429);

    const result = await analyzeMessageWithAi({
      config: { geminiApiKey: TEST_API_KEY },
      message: 'Sony XM5?',
      products: sampleProducts,
      synonyms: [],
    });

    expect(result).toEqual({ status: 'failed', reason: 'http_429' });
    expect(JSON.stringify(result)).not.toContain(TEST_API_KEY);
  });

  it('includes recent conversation history and returns natural suggested_reply for buying intent', async () => {
    const fetchMock = mockGeminiJson({
      sku: 'SONY-XM5-SLV',
      confidence: 0.94,
      intent: 'order_intent',
      reason: 'Customer wants to buy the Sony XM5 mentioned in the previous message.',
      suggested_reply:
        'បាទបង! Sony WH-1000XM5 (Silver) តម្លៃ $329.00 (នៅសល់ 1)។ បងសូមផ្ញើទីតាំង និងលេខទូរស័ព្ទមក ដើម្បីហាងរៀបចំបញ្ជាទិញជូនបងណាបង!',
    });

    const result = await analyzeMessageWithAi({
      config: { geminiApiKey: TEST_API_KEY },
      message: 'បងខ្ញុំចង់ទិញអាហ្នឹងមួយ',
      products: sampleProducts,
      synonyms: [],
      recentMessages: [
        { sender: 'customer', body: 'មានកាស Sony XM5 អត់បង?' },
        { sender: 'bot', body: 'Sony WH-1000XM5 (Silver) នៅសល់ 1 តម្លៃ $329.00។' },
      ],
    });

    expect(result.status).toBe('ok');
    if (result.status === 'ok') {
      expect(result.match.sku).toBe('SONY-XM5-SLV');
      expect(result.match.intent).toBe('order_intent');
      expect(result.match.suggestedReply).toContain('Sony WH-1000XM5');
    }
    const call = fetchMock.mock.calls.at(0) as readonly unknown[] | undefined;
    const init = call?.[1] as RequestInit | undefined;
    expect(String(init?.body)).toContain('Recent conversation history');
    expect(String(init?.body)).toContain('Sony WH-1000XM5');
  });

  it('defaults to gemini-3.5-flash-lite without thinkingBudget and enables thinkingBudget 0 on gemini-3-flash-preview fallback', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: 'not found' } }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        sku: null,
                        confidence: 0,
                        intent: 'general_question',
                        reason: 'Greeting.',
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    const result = await analyzeMessageWithAi({
      config: { geminiApiKey: TEST_API_KEY },
      message: 'Hello',
      products: sampleProducts,
      synonyms: [],
    });

    expect(result.status).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/gemini-3.5-flash-lite:generateContent');
    expect(String(fetchMock.mock.calls[0]?.[1]?.body)).not.toContain('thinkingBudget');
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('/gemini-3-flash-preview:generateContent');
    expect(String(fetchMock.mock.calls[1]?.[1]?.body)).toContain('"thinkingBudget":0');
  });

  it('transcribes and matches a voice note in one single Gemini call', async () => {
    const fetchMock = mockGeminiJson({
      transcript: 'មានកាស Sony XM5 អត់បង?',
      sku: 'SONY-XM5-SLV',
      confidence: 0.95,
      intent: 'stock_check',
      send_image: false,
      reason: 'Customer asked for Sony XM5 availability in Khmer.',
    });

    const result = await analyzeAudioMessageWithAi({
      config: { geminiApiKey: TEST_API_KEY },
      audio: { bytes: new Uint8Array([1, 2, 3, 4]), mimeType: 'audio/ogg' },
      products: sampleProducts,
      synonyms: [],
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[1]?.body)).toContain('AUDIO FIRST');
    expect(String(fetchMock.mock.calls[0]?.[1]?.body)).toContain('audio/ogg');
    expect(result).toMatchObject({
      status: 'ok',
      transcript: 'មានកាស Sony XM5 អត់បង?',
      match: { sku: 'SONY-XM5-SLV', intent: 'stock_check', confidence: 0.95 },
    });
  });

  it('returns an empty transcript for silent audio without matching a product', async () => {
    mockGeminiJson({
      transcript: '   ',
      sku: null,
      confidence: 0,
      intent: 'general_question',
      send_image: false,
      reason: 'No speech',
    });

    const result = await analyzeAudioMessageWithAi({
      config: { geminiApiKey: TEST_API_KEY },
      audio: { bytes: new Uint8Array([0, 0, 0, 0]), mimeType: 'audio/wav' },
      products: sampleProducts,
      synonyms: [],
    });

    expect(result).toMatchObject({ status: 'ok', transcript: '', match: { sku: null } });
  });

  it('forwards readyForPaymentQr only for matched order_intent responses', async () => {
    mockGeminiJson({
      sku: 'SONY-XM5-SLV',
      confidence: 0.96,
      intent: 'order_intent',
      ready_for_payment_qr: true,
      reason: 'Customer submitted delivery address and phone number.',
    });
    const orderReady = await analyzeMessageWithAi({
      config: { geminiApiKey: TEST_API_KEY },
      message: 'Name: Demo, Address: Street 1, Phone: 012345678',
      products: sampleProducts,
      synonyms: [],
    });
    expect(orderReady).toMatchObject({
      status: 'ok',
      match: { sku: 'SONY-XM5-SLV', intent: 'order_intent', readyForPaymentQr: true },
    });

    mockGeminiJson({
      sku: 'UNKNOWN-SKU',
      confidence: 0.9,
      intent: 'order_intent',
      ready_for_payment_qr: true,
      reason: 'Hallucinated SKU.',
    });
    const unknownSku = await analyzeMessageWithAi({
      config: { geminiApiKey: TEST_API_KEY },
      message: 'Name: Demo, Address: Street 1, Phone: 012345678',
      products: sampleProducts,
      synonyms: [],
    });
    expect(unknownSku).toMatchObject({
      status: 'ok',
      match: { sku: null, intent: 'clarification', readyForPaymentQr: false },
    });
  });
});
