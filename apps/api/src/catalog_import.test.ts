import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchProductsFromExternalApi,
  normalizeImportItems,
  parseProductsCsv,
  validateImportUrl,
} from './services/catalog_import_service';

describe('catalog_import_service', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects non-http URLs and blocked metadata hosts', () => {
    expect(validateImportUrl('file:///etc/passwd')).toMatchObject({
      status: 'failed',
      code: 'invalid_url',
    });
    expect(validateImportUrl('http://169.254.169.254/latest/meta-data')).toMatchObject({
      status: 'failed',
      code: 'blocked_host',
    });
    expect(validateImportUrl('https://supplier.example.com/products')).toBeInstanceOf(URL);
  });

  it('normalizes common field aliases and skips invalid rows', () => {
    const result = normalizeImportItems([
      {
        code: 'mx master 3',
        title: 'Logitech MX Master 3',
        description: 'Wireless mouse',
        price: '109.5',
        quantity: 4,
        image: 'https://example.com/mx.jpg',
      },
      {
        sku: 'BAD-ROW',
        name: 'Missing qty',
        price: 10,
      },
      {
        sku: 'MX-MASTER-3',
        name: 'Duplicate SKU',
        price: 99,
        qty: 2,
      },
    ]);

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      sku: 'MX-MASTER-3',
      name: 'Logitech MX Master 3',
      specs: 'Wireless mouse',
      price_usd: 109.5,
      stock_qty: 4,
      image_url: 'https://example.com/mx.jpg',
    });
    expect(result.skipped).toBe(2);
  });

  it('fetches products from an external JSON envelope and forwards optional auth header', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          products: [
            { sku: 'CAM-01', name: 'Webcam HD', price_usd: 49, stock_qty: 10 },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const outcome = await fetchProductsFromExternalApi({
      url: 'https://supplier.example.com/api/products',
      authHeaderName: 'X-API-Key',
      authToken: 'secret_supplier_key',
    });

    expect(outcome.status).toBe('ok');
    if (outcome.status === 'ok') {
      expect(outcome.items).toHaveLength(1);
      expect(outcome.items[0]?.sku).toBe('CAM-01');
    }
    const call = fetchMock.mock.calls.at(0) as readonly unknown[] | undefined;
    const init = call?.[1] as RequestInit | undefined;
    expect((init?.headers as Record<string, string>)['X-API-Key']).toBe('secret_supplier_key');
  });

  it('parses CSV with BOM, CRLF, quoted commas, and skips invalid rows', () => {
    const csv = [
      '\uFEFFsku,name,specs,price_usd,stock_qty,delivery_note,image_url',
      'MIC-PRO-1,"USB Mic, Black","Cardioid, plug and play",79.50,8,Same-day PP,https://example.com/mic.jpg',
      'BAD-ROW,"Missing qty","No stock",,',
    ].join('\r\n');

    const result = parseProductsCsv(csv);
    expect(result.status).toBe('ok');
    if (result.status === 'ok') {
      expect(result.items).toHaveLength(1);
      expect(result.items[0]).toMatchObject({
        sku: 'MIC-PRO-1',
        name: 'USB Mic, Black',
        specs: 'Cardioid, plug and play',
        price_usd: 79.5,
        stock_qty: 8,
        delivery_note: 'Same-day PP',
        image_url: 'https://example.com/mic.jpg',
      });
      expect(result.skipped).toBe(1);
    }
  });

  it('normalizes headers with spaces/currency, parses formatted prices, supports semicolons, and reports skip reasons', () => {
    const csv = [
      'Product Code;Product Name;Price (USD);Stock Qty',
      'KHM-01;"USB Hub Pro";"$1,299.50";15',
      'BAD-02;"Bad Price";"abc";5',
    ].join('\n');

    const result = parseProductsCsv(csv);
    expect(result.status).toBe('ok');
    if (result.status === 'ok') {
      expect(result.items).toHaveLength(1);
      expect(result.items[0]).toMatchObject({
        sku: 'KHM-01',
        name: 'USB Hub Pro',
        price_usd: 1299.5,
        stock_qty: 15,
      });
      expect(result.skipped).toBe(1);
      expect(result.detected_headers).toEqual([
        'Product Code',
        'Product Name',
        'Price (USD)',
        'Stock Qty',
      ]);
      expect(result.skip_reasons).toEqual({ invalid_price: 1 });
    }
  });
});
