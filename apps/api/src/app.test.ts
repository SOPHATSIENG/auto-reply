import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import { hasOnlySupportedTemplateVariables } from './routes/template_routes';
import type {
  CatalogProduct,
  CatalogService,
  StockUpdateResult,
  UpsertProductInput,
  UpsertProductResult,
} from './services/catalog_service';
import {
  parseSynonymPhrase,
  type ConfigurationService,
  type ConfigurationSnapshotDto,
  type CreateSynonymResult,
  type DeleteSynonymResult,
  type ReplyTemplatesDto,
  type ShopSettingsDto,
  type SynonymDto,
  type UpdateConfigurationResult,
  type UpdateSettingsResult,
} from './services/configuration_service';
import type { WorkflowService } from './services/workflow_service';

const sampleProduct: CatalogProduct = {
  sku: 'MX-MASTER-3',
  name: 'Logitech MX Master 3 Mouse',
  specs: 'Wireless · Ergonomic · 4000 DPI',
  price_usd: 109,
  stock_qty: 4,
  delivery_note: 'Same-day Phnom Penh (Free)',
  image_url: '/assets/images/mx_master_3_mouse_1798100906970.jpg',
};

const validProductPayload = {
  sku: 'MX-MASTER-3',
  name: 'Logitech MX Master 3 Mouse',
  specs: 'Wireless · Ergonomic · 4000 DPI',
  price_usd: 109,
  stock_qty: 4,
  delivery_note: 'Same-day Phnom Penh (Free)',
  image_url: '/assets/images/mx_master_3_mouse_1798100906970.jpg',
};

function createTestService(overrides: Partial<CatalogService> = {}): CatalogService {
  return {
    listProducts: vi.fn(async () => []),
    getProductBySku: vi.fn(async () => null),
    upsertProduct: vi.fn(
      async (): Promise<UpsertProductResult> => ({ product: sampleProduct, created: true })
    ),
    updateStock: vi.fn(async (): Promise<StockUpdateResult> => ({ status: 'not_found' })),
    deleteProducts: vi.fn(async (skus: string[]) => ({ deleted_skus: skus, blocked_skus: [] })),
    ...overrides,
  };
}

const TEST_WEB_ORIGIN = 'http://localhost:3000';
const TEST_WRITE_TOKEN = 'test_write_token_0123456789abcdef';

function api(app: ReturnType<typeof createApp>) {
  const withKey = (method: 'get' | 'post' | 'put' | 'patch' | 'delete', url: string) =>
    request(app)[method](url).set('X-API-Key', TEST_WRITE_TOKEN);
  return {
    get: (url: string) => withKey('get', url),
    post: (url: string) => withKey('post', url),
    put: (url: string) => withKey('put', url),
    patch: (url: string) => withKey('patch', url),
    delete: (url: string) => withKey('delete', url),
    options: (url: string) => request(app).options(url),
  };
}

const sampleTemplates: ReplyTemplatesDto = {
  instock: {
    body_kh: 'បាទ/ចាស {{product_name}} មានក្នុងស្តុក ({{stock_qty}}) តម្លៃ {{price_usd}}។',
    body_en: '{{product_name}} is in stock ({{stock_qty}} left) at {{price_usd}}.',
    updated_at: '2026-12-25T00:00:00.000Z',
  },
  oos: {
    body_kh: 'សូមអភ័យទោស {{product_name}} អស់ស្តុកបណ្តោះអាសន្ន។',
    body_en: 'Sorry, {{product_name}} is currently out of stock.',
    updated_at: '2026-12-25T00:00:00.000Z',
  },
  payment: {
    body_kh: 'សូមផ្ញើរូបភាពវិក្កយបត្រ ABA/KHQR ដើម្បីកក់ {{product_name}} ({{price_usd}})។',
    body_en: 'Please send your ABA/KHQR transfer slip to confirm {{product_name}} ({{price_usd}}).',
    updated_at: '2026-12-25T00:00:00.000Z',
  },
};

const validTemplatesPayload = {
  instock: {
    body_kh: 'បាទ/ចាស {{product_name}} មានក្នុងស្តុក ({{stock_qty}}) តម្លៃ {{price_usd}}។',
    body_en: '{{product_name}} is in stock ({{stock_qty}} left) at {{price_usd}}.',
  },
  oos: {
    body_kh: 'សូមអភ័យទោស {{product_name}} អស់ស្តុកបណ្តោះអាសន្ន។',
    body_en: 'Sorry, {{product_name}} is currently out of stock.',
  },
  payment: {
    body_kh: 'សូមផ្ញើរូបភាពវិក្កយបត្រ ABA/KHQR ដើម្បីកក់ {{product_name}} ({{price_usd}})។',
    body_en: 'Please send your ABA/KHQR transfer slip to confirm {{product_name}} ({{price_usd}}).',
  },
};

const sampleSettings: ShopSettingsDto = {
  confidence_threshold: 0.85,
  owner_telegram_id: '@shop_owner_kh',
  phnom_penh_fee_usd: 1.5,
  province_fee_usd: 2.5,
  free_over_usd: 120,
  updated_at: '2026-12-25T00:00:00.000Z',
};

const sampleSynonym: SynonymDto = {
  id: 'syn-1',
  label: 'ម៉ៅឥតខ្សែ / wireless mouse',
  phrases: ['ម៉ៅឥតខ្សែ', 'wireless mouse', 'mx3', 'mx master', 'mouse'],
  sku: 'MX-MASTER-3',
  boost: 0.18,
};

const sampleConfiguration: ConfigurationSnapshotDto = {
  templates: sampleTemplates,
  settings: sampleSettings,
  channels: [
    {
      channel: 'Messenger',
      name: 'Messenger',
      webhook_path: '/webhooks/messenger',
      description: 'Text, voice notes, and product photo attachments normalized to message.in.',
      is_enabled: true,
    },
    {
      channel: 'Instagram',
      name: 'Instagram DM',
      webhook_path: '/webhooks/instagram',
      description: 'Story replies, DMs, and image attachments routed to photo.scan.',
      is_enabled: true,
    },
    {
      channel: 'Telegram',
      name: 'Telegram Bot',
      webhook_path: '/webhooks/telegram',
      description: 'Handles customer chats plus inline ask.owner approval callbacks.',
      is_enabled: true,
    },
  ],
};

function createTestConfigurationService(
  overrides: Partial<ConfigurationService> = {}
): ConfigurationService {
  return {
    getTemplates: vi.fn(async () => sampleTemplates),
    updateTemplates: vi.fn(async () => sampleTemplates),
    getSettings: vi.fn(async () => sampleSettings),
    updateSettings: vi.fn(
      async (): Promise<UpdateSettingsResult> => ({ status: 'updated', settings: sampleSettings })
    ),
    getConfiguration: vi.fn(async () => sampleConfiguration),
    updateConfiguration: vi.fn(
      async (): Promise<UpdateConfigurationResult> => ({
        status: 'updated',
        configuration: sampleConfiguration,
      })
    ),
    listSynonyms: vi.fn(async () => []),
    createSynonym: vi.fn(
      async (): Promise<CreateSynonymResult> => ({ status: 'created', synonym: sampleSynonym })
    ),
    deleteSynonym: vi.fn(
      async (): Promise<DeleteSynonymResult> => ({ status: 'not_found' })
    ),
    ...overrides,
  };
}

function createTestWorkflowService(): WorkflowService {
  const unexpected = async (): Promise<never> => {
    throw new Error('Workflow service is not stubbed for this test.');
  };
  return {
    getWorkspace: vi.fn(unexpected),
    listThreads: vi.fn(unexpected),
    getThread: vi.fn(unexpected),
    getTelegramChatId: vi.fn(unexpected),
    deleteThread: vi.fn(unexpected),
    listApprovals: vi.fn(unexpected),
    listOrders: vi.fn(unexpected),
    sendManualReply: vi.fn(unexpected),
    approveTicket: vi.fn(unexpected),
    markTicketOutOfStock: vi.fn(unexpected),
    confirmOrder: vi.fn(unexpected),
    dispatchOrder: vi.fn(unexpected),
    simulateWebhook: vi.fn(unexpected),
  };
}

function createTestApp(options: Partial<CatalogService> = {}, checkDatabase = vi.fn(async () => {})) {
  return createApp({
    checkDatabase,
    catalogService: createTestService(options),
    configurationService: createTestConfigurationService(),
    workflowService: createTestWorkflowService(),
    webOrigin: TEST_WEB_ORIGIN,
    writeToken: TEST_WRITE_TOKEN,
  });
}

function createConfigTestApp(overrides: Partial<ConfigurationService> = {}) {
  return createApp({
    checkDatabase: vi.fn(async () => {}),
    catalogService: createTestService(),
    configurationService: createTestConfigurationService(overrides),
    workflowService: createTestWorkflowService(),
    webOrigin: TEST_WEB_ORIGIN,
    writeToken: TEST_WRITE_TOKEN,
  });
}

describe('GET /health', () => {
  it('returns the success envelope when the database is reachable', async () => {
    const app = createTestApp();

    const response = await api(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: { status: 'ok', database: 'up' },
      error: null,
      meta: {},
    });
  });

  it('returns the error envelope when the database is unavailable', async () => {
    const app = createTestApp({}, vi.fn(async () => Promise.reject(new Error('down'))));

    const response = await api(app).get('/health');

    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      data: null,
      error: {
        code: 'database_unavailable',
        message: 'Database health check failed.',
      },
      meta: {},
    });
  });
});

describe('GET /products', () => {
  it('returns the product list with a count in meta', async () => {
    const listProducts = vi.fn(async () => [sampleProduct]);
    const app = createTestApp({ listProducts });

    const response = await api(app).get('/products');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [sampleProduct],
      error: null,
      meta: { count: 1 },
    });
    expect(listProducts).toHaveBeenCalledOnce();
  });

  it('returns the error envelope when the catalog query fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = createTestApp({
      listProducts: vi.fn(async () => {
        throw new Error('database exploded');
      }),
    });

    const response = await api(app).get('/products');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      data: null,
      error: { code: 'internal_error', message: 'Unexpected server error.' },
      meta: {},
    });
    consoleError.mockRestore();
  });
});

describe('POST /products', () => {
  it('creates a product and returns 201 with created meta', async () => {
    const upsertProduct = vi.fn(
      async (): Promise<UpsertProductResult> => ({ product: sampleProduct, created: true })
    );
    const app = createTestApp({ upsertProduct });

    const response = await api(app).post('/products').send(validProductPayload);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      data: sampleProduct,
      error: null,
      meta: { created: true },
    });
    expect(upsertProduct).toHaveBeenCalledWith(validProductPayload);
  });

  it('updates an existing product and returns 200 with created false', async () => {
    const updatedProduct: CatalogProduct = {
      ...sampleProduct,
      name: 'Logitech MX Master 3S',
      price_usd: 119.5,
    };
    const upsertProduct = vi.fn(
      async (): Promise<UpsertProductResult> => ({ product: updatedProduct, created: false })
    );
    const app = createTestApp({ upsertProduct });

    const response = await api(app)
      .post('/products')
      .send({ ...validProductPayload, name: '  Logitech MX Master 3S  ', price_usd: 119.5 });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: updatedProduct,
      error: null,
      meta: { created: false },
    });
    expect(upsertProduct).toHaveBeenCalledWith({
      ...validProductPayload,
      name: 'Logitech MX Master 3S',
      price_usd: 119.5,
    });
  });

  it('allows omitting stock_qty and normalizes empty image_url to null', async () => {
    const upsertProduct = vi.fn(
      async (_input: UpsertProductInput): Promise<UpsertProductResult> => ({
        product: sampleProduct,
        created: true,
      })
    );
    const app = createTestApp({ upsertProduct });
    const { stock_qty: _stockQty, ...payloadWithoutStock } = validProductPayload;

    const response = await api(app)
      .post('/products')
      .send({ ...payloadWithoutStock, image_url: '' });

    expect(response.status).toBe(201);
    const calledWith = upsertProduct.mock.calls[0]?.[0];
    expect(calledWith).toEqual({ ...payloadWithoutStock, image_url: null });
    expect(calledWith && 'stock_qty' in calledWith).toBe(false);
  });

  it('rejects invalid payloads with 400 validation_error and does not call the service', async () => {
    const upsertProduct = vi.fn(
      async (): Promise<UpsertProductResult> => ({ product: sampleProduct, created: true })
    );
    const app = createTestApp({ upsertProduct });
    const invalidPayloads = [
      { ...validProductPayload, sku: 'BAD SKU!' },
      { ...validProductPayload, sku: '' },
      { ...validProductPayload, name: '   ' },
      { ...validProductPayload, price_usd: -1 },
      { ...validProductPayload, price_usd: 10.999 },
      { ...validProductPayload, price_usd: '109' },
      { ...validProductPayload, stock_qty: 1.5 },
      { ...validProductPayload, stock_qty: -1 },
      { ...validProductPayload, image_url: 'javascript:alert(1)' },
    ];

    for (const payload of invalidPayloads) {
      const response = await api(app).post('/products').send(payload);

      expect(response.status).toBe(400);
      expect(response.body.data).toBeNull();
      expect(response.body.error.code).toBe('validation_error');
    }
    expect(upsertProduct).not.toHaveBeenCalled();
  });

  it('returns 400 invalid_json for a malformed JSON body', async () => {
    const app = createTestApp();

    const response = await api(app)
      .post('/products')
      .set('Content-Type', 'application/json')
      .send('{"sku":');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      data: null,
      error: { code: 'invalid_json', message: 'Request body must be valid JSON.' },
      meta: {},
    });
  });

  it('returns 500 when the catalog service fails during upsert', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = createTestApp({
      upsertProduct: vi.fn(async () => {
        throw new Error('constraint failed');
      }),
    });

    const response = await api(app).post('/products').send(validProductPayload);

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('internal_error');
    consoleError.mockRestore();
  });
});

describe('GET /products/:sku', () => {
  it('returns a single product by SKU', async () => {
    const getProductBySku = vi.fn(async () => sampleProduct);
    const app = createTestApp({ getProductBySku });

    const response = await api(app).get('/products/MX-MASTER-3');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: sampleProduct,
      error: null,
      meta: {},
    });
    expect(getProductBySku).toHaveBeenCalledWith('MX-MASTER-3');
  });

  it('returns 404 with product_not_found for an unknown SKU', async () => {
    const app = createTestApp();

    const response = await api(app).get('/products/NOPE-1');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      data: null,
      error: {
        code: 'product_not_found',
        message: 'Product NOPE-1 was not found.',
      },
      meta: {},
    });
  });

  it('returns 400 validation_error for an overlong SKU', async () => {
    const getProductBySku = vi.fn(async () => sampleProduct);
    const app = createTestApp({ getProductBySku });

    const response = await api(app).get(`/products/${'A'.repeat(65)}`);

    expect(response.status).toBe(400);
    expect(response.body.data).toBeNull();
    expect(response.body.error.code).toBe('validation_error');
    expect(getProductBySku).not.toHaveBeenCalled();
  });
});

describe('PATCH /products/:sku/stock', () => {
  it('sets stock to an absolute value', async () => {
    const updatedProduct: CatalogProduct = { ...sampleProduct, stock_qty: 10 };
    const updateStock = vi.fn(
      async (): Promise<StockUpdateResult> => ({ status: 'updated', product: updatedProduct })
    );
    const app = createTestApp({ updateStock });

    const response = await api(app)
      .patch('/products/MX-MASTER-3/stock')
      .send({ mode: 'set', stock_qty: 10 });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: updatedProduct, error: null, meta: {} });
    expect(updateStock).toHaveBeenCalledWith('MX-MASTER-3', { mode: 'set', stock_qty: 10 });
  });

  it('adjusts stock by a positive or negative delta', async () => {
    const updatedProduct: CatalogProduct = { ...sampleProduct, stock_qty: 3 };
    const updateStock = vi.fn(
      async (): Promise<StockUpdateResult> => ({ status: 'updated', product: updatedProduct })
    );
    const app = createTestApp({ updateStock });

    const response = await api(app)
      .patch('/products/MX-MASTER-3/stock')
      .send({ mode: 'adjust', delta: -1 });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: updatedProduct, error: null, meta: {} });
    expect(updateStock).toHaveBeenCalledWith('MX-MASTER-3', { mode: 'adjust', delta: -1 });
  });

  it('returns 404 product_not_found for an unknown SKU', async () => {
    const app = createTestApp();

    const response = await api(app)
      .patch('/products/NOPE-1/stock')
      .send({ mode: 'set', stock_qty: 5 });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      data: null,
      error: { code: 'product_not_found', message: 'Product NOPE-1 was not found.' },
      meta: {},
    });
  });

  it('returns 409 insufficient_stock when an adjustment would go below zero', async () => {
    const updateStock = vi.fn(
      async (): Promise<StockUpdateResult> => ({ status: 'insufficient_stock', available: 1 })
    );
    const app = createTestApp({ updateStock });

    const response = await api(app)
      .patch('/products/SONY-XM5-SLV/stock')
      .send({ mode: 'adjust', delta: -2 });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      data: null,
      error: {
        code: 'insufficient_stock',
        message: 'Stock for SONY-XM5-SLV cannot be adjusted below zero.',
        details: { sku: 'SONY-XM5-SLV', available_stock: 1 },
      },
      meta: {},
    });
  });

  it('returns 409 stock_limit_exceeded when an adjustment would overflow the stock limit', async () => {
    const updateStock = vi.fn(
      async (): Promise<StockUpdateResult> => ({
        status: 'stock_limit_exceeded',
        max: 2_147_483_647,
      })
    );
    const app = createTestApp({ updateStock });

    const response = await api(app)
      .patch('/products/MX-MASTER-3/stock')
      .send({ mode: 'adjust', delta: 2_147_483_647 });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('stock_limit_exceeded');
    expect(response.body.error.details).toEqual({
      sku: 'MX-MASTER-3',
      max_stock_qty: 2_147_483_647,
    });
  });

  it('rejects invalid stock payloads with 400 validation_error', async () => {
    const updateStock = vi.fn(async (): Promise<StockUpdateResult> => ({ status: 'not_found' }));
    const app = createTestApp({ updateStock });
    const invalidPayloads = [
      {},
      { mode: 'set', stock_qty: -1 },
      { mode: 'set', stock_qty: 1.5 },
      { mode: 'set' },
      { mode: 'adjust', delta: 0.5 },
      { mode: 'adjust', delta: 2_147_483_648 },
      { mode: 'add', stock_qty: 1 },
    ];

    for (const payload of invalidPayloads) {
      const response = await api(app).patch('/products/MX-MASTER-3/stock').send(payload);

      expect(response.status).toBe(400);
      expect(response.body.data).toBeNull();
      expect(response.body.error.code).toBe('validation_error');
    }
    expect(updateStock).not.toHaveBeenCalled();
  });

  it('rejects an invalid SKU parameter with 400 validation_error', async () => {
    const updateStock = vi.fn(async (): Promise<StockUpdateResult> => ({ status: 'not_found' }));
    const app = createTestApp({ updateStock });

    const response = await api(app)
      .patch(`/products/${'A'.repeat(65)}/stock`)
      .send({ mode: 'set', stock_qty: 5 });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('validation_error');
    expect(updateStock).not.toHaveBeenCalled();
  });

  it('returns 500 when the catalog service fails during a stock update', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = createTestApp({
      updateStock: vi.fn(async () => {
        throw new Error('transaction failed');
      }),
    });

    const response = await api(app)
      .patch('/products/MX-MASTER-3/stock')
      .send({ mode: 'set', stock_qty: 5 });

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('internal_error');
    consoleError.mockRestore();
  });
});

describe('GET /templates', () => {
  it('returns the three bilingual reply templates keyed by template key', async () => {
    const app = createConfigTestApp();

    const response = await api(app).get('/templates');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: sampleTemplates, error: null, meta: {} });
  });

  it('returns 404 templates_not_found when templates are missing', async () => {
    const app = createConfigTestApp({ getTemplates: vi.fn(async () => null) });

    const response = await api(app).get('/templates');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      data: null,
      error: { code: 'templates_not_found', message: 'Reply templates are not configured.' },
      meta: {},
    });
  });

  it('returns 500 when the configuration service fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = createConfigTestApp({
      getTemplates: vi.fn(async () => {
        throw new Error('database exploded');
      }),
    });

    const response = await api(app).get('/templates');

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('internal_error');
    consoleError.mockRestore();
  });
});

describe('PUT /templates', () => {
  it('trims template bodies and updates all three templates together', async () => {
    const updateTemplates = vi.fn(async () => sampleTemplates);
    const app = createConfigTestApp({ updateTemplates });
    const payload = {
      ...validTemplatesPayload,
      instock: {
        body_kh: `  ${validTemplatesPayload.instock.body_kh}  `,
        body_en: `  ${validTemplatesPayload.instock.body_en}  `,
      },
    };

    const response = await api(app).put('/templates').send(payload);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: sampleTemplates, error: null, meta: {} });
    expect(updateTemplates).toHaveBeenCalledWith(validTemplatesPayload);
  });

  it('rejects invalid template payloads with 400 validation_error', async () => {
    const updateTemplates = vi.fn(async () => sampleTemplates);
    const app = createConfigTestApp({ updateTemplates });
    const { payment: _payment, ...missingPayment } = validTemplatesPayload;
    const invalidPayloads = [
      missingPayment,
      { ...validTemplatesPayload, instock: { body_kh: '   ', body_en: 'Valid' } },
      { ...validTemplatesPayload, oos: { body_kh: 'Valid', body_en: '' } },
      { ...validTemplatesPayload, oos: { body_kh: 'Hi {{customer_name}}', body_en: 'Valid' } },
      { ...validTemplatesPayload, payment: { body_kh: 'Hi {{ product_name }}', body_en: 'Valid' } },
      { ...validTemplatesPayload, instock: { body_kh: 'Valid' } },
      { ...validTemplatesPayload, instock: { body_kh: 123, body_en: 'Valid' } },
      { ...validTemplatesPayload, instock: { body_kh: 'x'.repeat(2001), body_en: 'Valid' } },
      { ...validTemplatesPayload, extra: { body_kh: 'Valid', body_en: 'Valid' } },
    ];

    for (const payload of invalidPayloads) {
      const response = await api(app).put('/templates').send(payload);

      expect(response.status).toBe(400);
      expect(response.body.data).toBeNull();
      expect(response.body.error.code).toBe('validation_error');
    }
    expect(updateTemplates).not.toHaveBeenCalled();
  });

  it('returns 500 when the configuration service fails during an update', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = createConfigTestApp({
      updateTemplates: vi.fn(async () => {
        throw new Error('transaction failed');
      }),
    });

    const response = await api(app).put('/templates').send(validTemplatesPayload);

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('internal_error');
    consoleError.mockRestore();
  });
});

describe('GET /settings', () => {
  it('returns the shop settings', async () => {
    const app = createConfigTestApp();

    const response = await api(app).get('/settings');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: sampleSettings, error: null, meta: {} });
  });

  it('returns 404 settings_not_found when the settings row is missing', async () => {
    const app = createConfigTestApp({ getSettings: vi.fn(async () => null) });

    const response = await api(app).get('/settings');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      data: null,
      error: { code: 'settings_not_found', message: 'Shop settings are not configured.' },
      meta: {},
    });
  });
});

describe('PATCH /settings', () => {
  it('updates only the provided settings and trims the owner Telegram ID', async () => {
    const updatedSettings: ShopSettingsDto = {
      ...sampleSettings,
      confidence_threshold: 0.9,
      owner_telegram_id: '@new_owner',
      free_over_usd: 150.5,
    };
    const updateSettings = vi.fn(
      async (): Promise<UpdateSettingsResult> => ({ status: 'updated', settings: updatedSettings })
    );
    const app = createConfigTestApp({ updateSettings });

    const response = await api(app).patch('/settings').send({
      confidence_threshold: 0.9,
      owner_telegram_id: '  @new_owner  ',
      free_over_usd: 150.5,
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: updatedSettings, error: null, meta: {} });
    expect(updateSettings).toHaveBeenCalledWith({
      confidence_threshold: 0.9,
      owner_telegram_id: '@new_owner',
      free_over_usd: 150.5,
    });
  });

  it('rejects invalid settings payloads with 400 validation_error', async () => {
    const updateSettings = vi.fn(
      async (): Promise<UpdateSettingsResult> => ({ status: 'updated', settings: sampleSettings })
    );
    const app = createConfigTestApp({ updateSettings });
    const invalidPayloads = [
      {},
      { confidence_threshold: 0.49 },
      { confidence_threshold: 0.995 },
      { confidence_threshold: 0.855 },
      { confidence_threshold: 0.5 + 0.001 },
      { confidence_threshold: 1 },
      { confidence_threshold: '0.85' },
      { owner_telegram_id: '   ' },
      { owner_telegram_id: 'a'.repeat(65) },
      { phnom_penh_fee_usd: -1 },
      { province_fee_usd: 1.999 },
      { free_over_usd: '120' },
      { unknown_setting: true },
    ];

    for (const payload of invalidPayloads) {
      const response = await api(app).patch('/settings').send(payload);

      expect(response.status).toBe(400);
      expect(response.body.data).toBeNull();
      expect(response.body.error.code).toBe('validation_error');
    }
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it('accepts boundary confidence thresholds and fees', async () => {
    const updateSettings = vi.fn(
      async (): Promise<UpdateSettingsResult> => ({ status: 'updated', settings: sampleSettings })
    );
    const app = createConfigTestApp({ updateSettings });

    const lower = await api(app)
      .patch('/settings')
      .send({ confidence_threshold: 0.5, phnom_penh_fee_usd: 0, free_over_usd: 99999999.99 });
    const upper = await api(app).patch('/settings').send({ confidence_threshold: 0.99 });

    expect(lower.status).toBe(200);
    expect(upper.status).toBe(200);
    expect(updateSettings).toHaveBeenCalledTimes(2);
  });

  it('returns 404 settings_not_found when there is no settings row to update', async () => {
    const app = createConfigTestApp({
      updateSettings: vi.fn(async (): Promise<UpdateSettingsResult> => ({ status: 'not_found' })),
    });

    const response = await api(app).patch('/settings').send({ confidence_threshold: 0.9 });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      data: null,
      error: { code: 'settings_not_found', message: 'Shop settings are not configured.' },
      meta: {},
    });
  });

  it('returns 500 when the configuration service fails during a settings update', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = createConfigTestApp({
      updateSettings: vi.fn(async () => {
        throw new Error('update failed');
      }),
    });

    const response = await api(app).patch('/settings').send({ confidence_threshold: 0.9 });

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('internal_error');
    consoleError.mockRestore();
  });
});

describe('GET /synonyms', () => {
  it('returns the synonym rules with a count in meta', async () => {
    const app = createConfigTestApp({ listSynonyms: vi.fn(async () => [sampleSynonym]) });

    const response = await api(app).get('/synonyms');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: [sampleSynonym],
      error: null,
      meta: { count: 1 },
    });
  });

  it('returns an empty list when no synonym rules exist', async () => {
    const app = createConfigTestApp();

    const response = await api(app).get('/synonyms');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: [], error: null, meta: { count: 0 } });
  });
});

describe('POST /synonyms', () => {
  it('creates a synonym rule and returns 201', async () => {
    const createSynonym = vi.fn(
      async (): Promise<CreateSynonymResult> => ({ status: 'created', synonym: sampleSynonym })
    );
    const app = createConfigTestApp({ createSynonym });

    const response = await api(app)
      .post('/synonyms')
      .send({ phrase: '  ម៉ៅឥតខ្សែ / wireless mouse  ', sku: '  MX-MASTER-3  ' });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ data: sampleSynonym, error: null, meta: {} });
    expect(createSynonym).toHaveBeenCalledWith({
      phrase: 'ម៉ៅឥតខ្សែ / wireless mouse',
      sku: 'MX-MASTER-3',
    });
  });

  it('returns 404 product_not_found when the target SKU does not exist', async () => {
    const app = createConfigTestApp({
      createSynonym: vi.fn(
        async (): Promise<CreateSynonymResult> => ({ status: 'product_not_found' })
      ),
    });

    const response = await api(app)
      .post('/synonyms')
      .send({ phrase: 'no such item', sku: 'nope-1' });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      data: null,
      error: { code: 'product_not_found', message: 'Product NOPE-1 was not found.' },
      meta: {},
    });
  });

  it('rejects invalid synonym payloads with 400 validation_error', async () => {
    const createSynonym = vi.fn(
      async (): Promise<CreateSynonymResult> => ({ status: 'created', synonym: sampleSynonym })
    );
    const app = createConfigTestApp({ createSynonym });
    const invalidPayloads = [
      {},
      { phrase: '   ', sku: 'MX-MASTER-3' },
      { phrase: ' / , ', sku: 'MX-MASTER-3' },
      { phrase: 'a'.repeat(501), sku: 'MX-MASTER-3' },
      { phrase: 'a'.repeat(201), sku: 'MX-MASTER-3' },
      { phrase: 'mouse', sku: 'BAD SKU!' },
      { phrase: 'mouse' },
      { phrase: 'mouse', sku: 'MX-MASTER-3', boost: 0.5 },
    ];

    for (const payload of invalidPayloads) {
      const response = await api(app).post('/synonyms').send(payload);

      expect(response.status).toBe(400);
      expect(response.body.data).toBeNull();
      expect(response.body.error.code).toBe('validation_error');
    }
    expect(createSynonym).not.toHaveBeenCalled();
  });

  it('returns 500 when the configuration service fails during synonym creation', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = createConfigTestApp({
      createSynonym: vi.fn(async () => {
        throw new Error('insert failed');
      }),
    });

    const response = await api(app)
      .post('/synonyms')
      .send({ phrase: 'wireless mouse', sku: 'MX-MASTER-3' });

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('internal_error');
    consoleError.mockRestore();
  });
});

describe('DELETE /synonyms/:id', () => {
  it('deletes a synonym rule and returns the removed row', async () => {
    const deleteSynonym = vi.fn(
      async (): Promise<DeleteSynonymResult> => ({ status: 'deleted', synonym: sampleSynonym })
    );
    const app = createConfigTestApp({ deleteSynonym });

    const response = await api(app).delete('/synonyms/syn-1');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: sampleSynonym, error: null, meta: {} });
    expect(deleteSynonym).toHaveBeenCalledWith('syn-1');
  });

  it('returns 404 synonym_not_found for an unknown id', async () => {
    const app = createConfigTestApp();

    const response = await api(app).delete('/synonyms/syn-999');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      data: null,
      error: { code: 'synonym_not_found', message: 'Synonym syn-999 was not found.' },
      meta: {},
    });
  });

  it('returns 400 validation_error for an invalid synonym id', async () => {
    const deleteSynonym = vi.fn(
      async (): Promise<DeleteSynonymResult> => ({ status: 'deleted', synonym: sampleSynonym })
    );
    const app = createConfigTestApp({ deleteSynonym });

    const response = await api(app).delete('/synonyms/bad%20id!');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('validation_error');
    expect(deleteSynonym).not.toHaveBeenCalled();
  });

  it('returns 500 when the configuration service fails during synonym deletion', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = createConfigTestApp({
      deleteSynonym: vi.fn(async () => {
        throw new Error('delete failed');
      }),
    });

    const response = await api(app).delete('/synonyms/syn-1');

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('internal_error');
    consoleError.mockRestore();
  });
});

describe('configuration domain helpers', () => {
  it('splits synonym phrases on "/" and ",", trimming and lowercasing while keeping the label', () => {
    expect(parseSynonymPhrase('  ម៉ៅឥតខ្សែ / Wireless Mouse, mx3 ,, ')).toEqual({
      label: 'ម៉ៅឥតខ្សែ / Wireless Mouse, mx3 ,,',
      phrases: ['ម៉ៅឥតខ្សែ', 'wireless mouse', 'mx3'],
    });
  });

  it('accepts the four supported template variables and plain text', () => {
    expect(
      hasOnlySupportedTemplateVariables(
        '{{product_name}} · {{stock_qty}} · {{price_usd}} · {{delivery_note}}'
      )
    ).toBe(true);
    expect(hasOnlySupportedTemplateVariables('No placeholders here.')).toBe(true);
  });

  it('rejects unknown, spaced, or multiline template placeholder tokens', () => {
    expect(hasOnlySupportedTemplateVariables('Hi {{customer_name}}')).toBe(false);
    expect(hasOnlySupportedTemplateVariables('Hi {{ product_name }}')).toBe(false);
    expect(hasOnlySupportedTemplateVariables('Hi {{product_name\n}}')).toBe(false);
  });
});

describe('GET /configuration', () => {
  it('returns templates, settings, and channel switches in one snapshot', async () => {
    const app = createConfigTestApp();

    const response = await api(app).get('/configuration');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: sampleConfiguration, error: null, meta: {} });
  });

  it('returns 404 configuration_not_found when settings or templates are missing', async () => {
    const app = createConfigTestApp({ getConfiguration: vi.fn(async () => null) });

    const response = await api(app).get('/configuration');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('configuration_not_found');
  });
});

describe('PATCH /configuration', () => {
  it('updates templates, settings, and channels in a single call', async () => {
    const updateConfiguration = vi.fn(
      async (): Promise<UpdateConfigurationResult> => ({
        status: 'updated',
        configuration: sampleConfiguration,
      })
    );
    const app = createConfigTestApp({ updateConfiguration });
    const payload = {
      templates: validTemplatesPayload,
      settings: { phnom_penh_fee_usd: 2, province_fee_usd: 3, free_over_usd: 150 },
      channels: [{ channel: 'Telegram', enabled: false }],
    };

    const response = await api(app).patch('/configuration').send(payload);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: sampleConfiguration, error: null, meta: {} });
    expect(updateConfiguration).toHaveBeenCalledWith(payload);
  });

  it('rejects empty or malformed payloads with 400 validation_error', async () => {
    const updateConfiguration = vi.fn(
      async (): Promise<UpdateConfigurationResult> => ({
        status: 'updated',
        configuration: sampleConfiguration,
      })
    );
    const app = createConfigTestApp({ updateConfiguration });
    const invalidPayloads = [
      {},
      { templates: validTemplatesPayload, unknown: true },
      { settings: {} },
      { settings: { confidence_threshold: 0.49 } },
      { channels: [] },
      { channels: [{ channel: 'Messenger', enabled: true }, { channel: 'Messenger', enabled: false }] },
      { channels: [{ channel: 'WhatsApp', enabled: true }] },
      { templates: { ...validTemplatesPayload, oos: { body_kh: 'Hi {{bad}}', body_en: 'Hi' } } },
    ];

    for (const payload of invalidPayloads) {
      const response = await api(app).patch('/configuration').send(payload);

      expect(response.status).toBe(400);
      expect(response.body.data).toBeNull();
      expect(response.body.error.code).toBe('validation_error');
    }
    expect(updateConfiguration).not.toHaveBeenCalled();
  });

  it('returns 404 when settings or channel rows are missing', async () => {
    const app = createConfigTestApp({
      updateConfiguration: vi.fn(
        async (): Promise<UpdateConfigurationResult> => ({ status: 'not_found', resource: 'channels' })
      ),
    });

    const response = await api(app)
      .patch('/configuration')
      .send({ channels: [{ channel: 'Messenger', enabled: false }] });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('channels_not_found');
  });
});

describe('write auth', () => {
  it('rejects mutating requests without X-API-Key', async () => {
    const app = createTestApp();

    const response = await request(app).post('/products').send(validProductPayload);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      data: null,
      error: { code: 'unauthorized', message: 'Write requests require a valid X-API-Key header.' },
      meta: {},
    });
  });

  it('rejects mutating requests with the wrong X-API-Key', async () => {
    const app = createTestApp();

    const response = await request(app)
      .patch('/products/MX-MASTER-3/stock')
      .set('X-API-Key', 'wrong-token')
      .send({ mode: 'set', stock_qty: 5 });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('unauthorized');
  });

  it('keeps reads and preflight requests public', async () => {
    const app = createTestApp();

    const read = await request(app).get('/products');
    const preflight = await request(app).options('/products');

    expect(read.status).toBe(200);
    expect(preflight.status).toBe(204);
  });
});

describe('CORS', () => {
  it('allows the configured web origin on requests', async () => {
    const app = createTestApp();

    const response = await api(app).get('/products').set('Origin', TEST_WEB_ORIGIN);

    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe(TEST_WEB_ORIGIN);
    expect(response.headers['access-control-allow-methods']).toBe(
      'GET,POST,PUT,PATCH,DELETE,OPTIONS'
    );
    expect(response.headers.vary).toContain('Origin');
  });

  it('answers preflight requests from the configured web origin', async () => {
    const app = createTestApp();

    const response = await api(app)
      .options('/products/MX-MASTER-3/stock')
      .set('Origin', TEST_WEB_ORIGIN)
      .set('Access-Control-Request-Method', 'PATCH')
      .set('Access-Control-Request-Headers', 'content-type');

    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe(TEST_WEB_ORIGIN);
    expect(response.headers['access-control-allow-methods']).toContain('PATCH');
    expect(response.headers['access-control-allow-methods']).toContain('PUT');
    expect(response.headers['access-control-allow-methods']).toContain('DELETE');
    expect(response.headers['access-control-allow-headers']).toContain('Content-Type');
    expect(response.headers['access-control-allow-headers']).toContain('X-API-Key');
  });

  it('does not allow other origins', async () => {
    const app = createTestApp();

    const response = await api(app)
      .options('/products')
      .set('Origin', 'http://evil.example')
      .set('Access-Control-Request-Method', 'GET');

    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    expect(response.headers.vary).toContain('Origin');
  });
});
