import { MAX_STOCK_QTY } from './catalog_service';

const IMPORT_TIMEOUT_MS = 10_000;
const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
const MAX_IMPORT_ITEMS = 500;
const MAX_PRICE_USD = 99_999_999.99;

const BLOCKED_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.goog',
]);

export interface NormalizedImportProduct {
  sku: string;
  name: string;
  specs: string;
  price_usd: number;
  stock_qty: number;
  delivery_note: string;
  image_url: string | null;
}

export interface ImportFetchResult {
  status: 'ok';
  items: NormalizedImportProduct[];
  skipped: number;
  detected_headers?: string[];
  skip_reasons?: Record<string, number>;
}

export interface ImportFetchError {
  status: 'failed';
  code: 'invalid_url' | 'blocked_host' | 'fetch_failed' | 'invalid_json' | 'invalid_shape';
  message: string;
}

export type CatalogImportFetchOutcome = ImportFetchResult | ImportFetchError;

export function validateImportUrl(rawUrl: string): URL | ImportFetchError {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { status: 'failed', code: 'invalid_url', message: 'Enter a valid http:// or https:// URL.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { status: 'failed', code: 'invalid_url', message: 'Only http:// and https:// URLs are allowed.' };
  }

  if (BLOCKED_HOSTS.has(parsed.hostname.toLowerCase())) {
    return { status: 'failed', code: 'blocked_host', message: 'That host is not allowed for imports.' };
  }

  return parsed;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractItemsArray(payload: unknown): unknown[] | null {
  if (Array.isArray(payload)) return payload;
  if (!isRecord(payload)) return null;

  for (const key of ['data', 'products', 'items', 'results']) {
    const candidate = payload[key];
    if (Array.isArray(candidate)) return candidate;
  }
  return null;
}

function firstString(record: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim().length > 0) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return null;
}

function parseNumericValue(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const cleaned = value
    .trim()
    .replace(/^(usd|us\$|\$)\s*/i, '')
    .replace(/\s*(usd|pcs|pc|units?)$/i, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '');
  if (cleaned.length === 0) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function firstNumber(record: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const parsed = parseNumericValue(record[key]);
    if (parsed !== null) return parsed;
  }
  return null;
}

function sanitizeSku(raw: string): string | null {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned.length > 0 ? cleaned : null;
}

function sanitizeImageUrl(raw: string | null): string | null {
  if (!raw) return null;
  if (raw.startsWith('/') || raw.startsWith('http://') || raw.startsWith('https://')) {
    return raw.slice(0, 500);
  }
  return null;
}

export function normalizeImportItems(
  rawItems: unknown[],
  defaultDeliveryNote = 'Same-day Phnom Penh'
): {
  items: NormalizedImportProduct[];
  skipped: number;
  skip_reasons: Record<string, number>;
} {
  const items: NormalizedImportProduct[] = [];
  const seenSkus = new Set<string>();
  const skipReasons: Record<string, number> = {};
  let skipped = 0;

  const recordSkip = (reason: string) => {
    skipped += 1;
    skipReasons[reason] = (skipReasons[reason] ?? 0) + 1;
  };

  for (const entry of rawItems.slice(0, MAX_IMPORT_ITEMS)) {
    if (!isRecord(entry)) {
      recordSkip('invalid_row');
      continue;
    }

    const rawSku = firstString(entry, [
      'sku',
      'SKU',
      'code',
      'product_code',
      'item_code',
      'product_id',
      'barcode',
      'model',
      'id',
    ]);
    const sku = rawSku ? sanitizeSku(rawSku) : null;
    const name = firstString(entry, [
      'name',
      'title',
      'product_name',
      'product',
      'item_name',
      'item',
    ]);
    const rawPrice = firstNumber(entry, [
      'price_usd',
      'price',
      'unit_price',
      'sale_price',
      'selling_price',
      'retail_price',
      'regular_price',
    ]);
    const rawQty = firstNumber(entry, [
      'stock_qty',
      'stock',
      'qty',
      'quantity',
      'inventory',
      'stock_quantity',
      'qty_in_stock',
      'on_hand',
      'available',
    ]);

    if (!sku) {
      recordSkip('missing_sku');
      continue;
    }
    if (!name) {
      recordSkip('missing_name');
      continue;
    }
    if (rawPrice === null || rawPrice < 0 || rawPrice > MAX_PRICE_USD) {
      recordSkip('invalid_price');
      continue;
    }
    if (rawQty === null || rawQty < 0 || rawQty > MAX_STOCK_QTY) {
      recordSkip('invalid_stock');
      continue;
    }
    if (seenSkus.has(sku)) {
      recordSkip('duplicate_sku');
      continue;
    }

    seenSkus.add(sku);
    const specs =
      firstString(entry, ['specs', 'description', 'summary', 'category', 'brand']) ??
      'Imported from API';
    const deliveryNote =
      firstString(entry, ['delivery_note', 'delivery', 'shipping_note']) ?? defaultDeliveryNote;
    const imageUrl = sanitizeImageUrl(
      firstString(entry, ['image_url', 'image', 'thumbnail', 'photo', 'photo_url'])
    );

    items.push({
      sku,
      name: name.slice(0, 200),
      specs: specs.slice(0, 500),
      price_usd: Math.round(rawPrice * 100) / 100,
      stock_qty: Math.round(rawQty),
      delivery_note: deliveryNote.slice(0, 500),
      image_url: imageUrl,
    });
  }

  return { items, skipped, skip_reasons: skipReasons };
}

function normalizeHeaderKey(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function detectCsvDelimiter(headerLine: string): ',' | ';' | '\t' {
  const candidates: (',' | ';' | '\t')[] = [',', ';', '\t'];
  let best: ',' | ';' | '\t' = ',';
  let bestCount = -1;
  for (const delimiter of candidates) {
    let count = 0;
    let inQuotes = false;
    for (let i = 0; i < headerLine.length; i += 1) {
      const ch = headerLine[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (!inQuotes && ch === delimiter) {
        count += 1;
      }
    }
    if (count > bestCount) {
      bestCount = count;
      best = delimiter;
    }
  }
  return best;
}

function splitCsvLine(line: string, delimiter: ',' | ';' | '\t' = ','): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

/**
 * Parses CSV text into raw row objects and normalizes them with the same rules as API import.
 */
export function parseProductsCsv(
  csvText: string,
  defaultDeliveryNote = 'Same-day Phnom Penh'
): ImportFetchResult | ImportFetchError {
  if (Buffer.byteLength(csvText, 'utf8') > MAX_IMPORT_BYTES) {
    return {
      status: 'failed',
      code: 'invalid_shape',
      message: 'CSV file exceeds the 2 MB import limit.',
    };
  }

  const cleaned = csvText.replace(/^\uFEFF/, '');
  const lines = cleaned
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 2) {
    return {
      status: 'failed',
      code: 'invalid_shape',
      message: 'CSV must include a header row and at least one product row.',
    };
  }

  const headerLine = lines[0] ?? '';
  const delimiter = detectCsvDelimiter(headerLine);
  const rawHeaders = splitCsvLine(headerLine, delimiter);
  const headers = rawHeaders.map((header) => normalizeHeaderKey(header));
  if (headers.length === 0 || headers.every((h) => h.length === 0)) {
    return {
      status: 'failed',
      code: 'invalid_shape',
      message: 'CSV header row is empty.',
    };
  }

  const rawItems: Record<string, string>[] = [];
  for (const line of lines.slice(1)) {
    const values = splitCsvLine(line, delimiter);
    const row: Record<string, string> = {};
    headers.forEach((header, index) => {
      if (header.length > 0) {
        row[header] = values[index] ?? '';
      }
    });
    rawItems.push(row);
  }

  const normalized = normalizeImportItems(rawItems, defaultDeliveryNote);
  return {
    status: 'ok',
    items: normalized.items,
    skipped: normalized.skipped,
    detected_headers: rawHeaders.filter((h) => h.length > 0),
    skip_reasons: normalized.skip_reasons,
  };
}

/**
 * Fetches and normalizes products/stock from an external JSON API endpoint.
 * Never logs or includes auth tokens in errors or return values.
 */
export async function fetchProductsFromExternalApi(options: {
  url: string;
  authHeaderName?: string;
  authToken?: string;
  defaultDeliveryNote?: string;
}): Promise<CatalogImportFetchOutcome> {
  const validatedUrl = validateImportUrl(options.url);
  if ('status' in validatedUrl) return validatedUrl;

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.authHeaderName && options.authToken) {
    headers[options.authHeaderName] = options.authToken;
  }

  let response: Response;
  try {
    response = await fetch(validatedUrl.toString(), {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(IMPORT_TIMEOUT_MS),
    });
  } catch {
    return {
      status: 'failed',
      code: 'fetch_failed',
      message: 'Could not reach the external API URL or the request timed out.',
    };
  }

  if (!response.ok) {
    return {
      status: 'failed',
      code: 'fetch_failed',
      message: `External API returned HTTP ${response.status}.`,
    };
  }

  let text: string;
  try {
    text = await response.text();
  } catch {
    return {
      status: 'failed',
      code: 'fetch_failed',
      message: 'Could not read the external API response body.',
    };
  }

  if (Buffer.byteLength(text, 'utf8') > MAX_IMPORT_BYTES) {
    return {
      status: 'failed',
      code: 'invalid_shape',
      message: 'External API response exceeds the 2 MB import limit.',
    };
  }

  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    return {
      status: 'failed',
      code: 'invalid_json',
      message: 'External API did not return valid JSON.',
    };
  }

  const rawItems = extractItemsArray(payload);
  if (!rawItems) {
    return {
      status: 'failed',
      code: 'invalid_shape',
      message:
        'Expected a JSON array or an object with a "data", "products", "items", or "results" array.',
    };
  }

  const normalized = normalizeImportItems(rawItems, options.defaultDeliveryNote);
  return { status: 'ok', items: normalized.items, skipped: normalized.skipped };
}
