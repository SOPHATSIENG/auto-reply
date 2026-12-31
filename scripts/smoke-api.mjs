#!/usr/bin/env node
// In-repo API smoke check. Runs against a live API + Postgres (see HARNESS.md).
// Read-only except a no-op configuration PATCH and one simulated webhook that is
// deduplicated by a fixed external message id, so repeated runs add no new threads.
import assert from 'node:assert/strict';

try {
  process.loadEnvFile('.env');
} catch {
  // A missing root .env is reported by the checks below.
}

const BASE_URL = (process.env.SMOKE_API_URL ?? `http://localhost:${process.env.API_PORT ?? 4141}`)
  .replace(/\/+$/, '');
const WRITE_TOKEN = process.env.API_WRITE_TOKEN;
const SMOKE_MESSAGE_ID = 'smoke-fixed-message-1';

let passed = 0;
const failures = [];

async function call(method, path, { body, auth = true } = {}) {
  const headers = { Accept: 'application/json' };
  if (auth && WRITE_TOKEN) headers['X-API-Key'] = WRITE_TOKEN;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`${method} ${path} returned non-JSON (HTTP ${response.status})`);
  }
  return { status: response.status, payload };
}

async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.log(`FAIL  ${name}`);
  }
}

function expectOk(response, path) {
  assert.equal(
    response.status,
    200,
    `${path} expected HTTP 200, got ${response.status}: ${JSON.stringify(response.payload)}`
  );
  assert.equal(response.payload?.error, null, `${path} must return a null error`);
}

function expectError(response, code) {
  assert.equal(response.payload?.error?.code, code, `expected error code ${code}`);
}

if (!WRITE_TOKEN) {
  console.error('API_WRITE_TOKEN is not set. Add it to the root .env (see .env.example).');
  process.exit(1);
}

console.log(`Shop Bot API smoke check against ${BASE_URL}\n`);

await check('GET /health reports database up', async () => {
  const response = await call('GET', '/health', { auth: false });
  expectOk(response, '/health');
  assert.equal(response.payload.data.status, 'ok');
  assert.equal(response.payload.data.database, 'up');
});

await check('Write without X-API-Key is rejected with 401', async () => {
  const response = await call('POST', '/products', {
    auth: false,
    body: { sku: 'SMOKE-NO-AUTH', name: 'Smoke', specs: 'x', price_usd: 1, delivery_note: 'x' },
  });
  assert.equal(response.status, 401);
  expectError(response, 'unauthorized');
});

let originalThreshold;
let originalOwnerId;

await check('GET /workspace returns the console snapshot', async () => {
  const response = await call('GET', '/workspace');
  expectOk(response, '/workspace');
  for (const key of ['products', 'synonyms', 'threads', 'approvals', 'orders']) {
    assert.ok(Array.isArray(response.payload.data[key]), `workspace.${key} must be an array`);
  }
  assert.ok(response.payload.data.configuration, 'workspace.configuration is required');
});

await check('GET /configuration returns templates, settings, channels', async () => {
  const response = await call('GET', '/configuration');
  expectOk(response, '/configuration');
  const { templates, settings, channels } = response.payload.data;
  for (const key of ['instock', 'oos', 'payment']) {
    assert.ok(templates?.[key], `template ${key} is required`);
  }
  originalThreshold = settings.confidence_threshold;
  originalOwnerId = settings.owner_telegram_id;
  assert.equal(channels.length, 3, 'expected three channel settings');
});

await check('PATCH /configuration rejects an out-of-range threshold', async () => {
  const response = await call('PATCH', '/configuration', {
    body: { settings: { confidence_threshold: 0.4 } },
  });
  assert.equal(response.status, 400);
  expectError(response, 'validation_error');
});

await check('GET /configuration still holds the saved threshold after a bad PATCH', async () => {
  const response = await call('GET', '/configuration');
  expectOk(response, '/configuration');
  assert.equal(response.payload.data.settings.confidence_threshold, originalThreshold);
});

await check('PATCH /configuration round-trips the saved settings', async () => {
  const response = await call('PATCH', '/configuration', {
    body: {
      settings: {
        confidence_threshold: originalThreshold,
        owner_telegram_id: originalOwnerId,
      },
    },
  });
  expectOk(response, '/configuration');
  assert.equal(response.payload.data.settings.confidence_threshold, originalThreshold);
});

await check('POST /webhooks/simulate deduplicates a repeated message id', async () => {
  const body = {
    customer: 'Smoke Check',
    channel: 'Messenger',
    input_type: 'Text',
    message: 'Logitech MX Master price?',
    external_message_id: SMOKE_MESSAGE_ID,
  };
  const first = await call('POST', '/webhooks/simulate', { body });
  expectOk(first, '/webhooks/simulate');
  assert.ok(['auto-reply', 'ask-owner'].includes(first.payload.data.routed_to));

  const second = await call('POST', '/webhooks/simulate', { body });
  expectOk(second, '/webhooks/simulate');
  assert.equal(second.payload.meta.deduplicated, true, 'second send must be deduplicated');
});

await check('POST /webhooks/simulate rejects an empty message', async () => {
  const response = await call('POST', '/webhooks/simulate', {
    body: { customer: 'Smoke Check', channel: 'Messenger', input_type: 'Text', message: '  ' },
  });
  assert.equal(response.status, 400);
  expectError(response, 'validation_error');
});

await check('Real platform webhooks stay 501 until signatures exist', async () => {
  const response = await call('POST', '/webhooks/messenger', { body: {} });
  assert.equal(response.status, 501);
  expectError(response, 'webhook_not_implemented');
});

await check('Telegram webhook needs its own secret, not X-API-Key', async () => {
  // No X-API-Key on purpose: the route authenticates with X-Telegram-Bot-Api-Secret-Token.
  const response = await call('POST', '/webhooks/telegram', {
    auth: false,
    body: { update_id: 1, message: { message_id: 1, chat: { id: 1 }, text: 'smoke' } },
  });
  assert.ok(
    response.status === 401 || response.status === 503,
    `expected 401 or 503, got ${response.status}: ${JSON.stringify(response.payload)}`
  );
  assert.ok(
    response.payload?.error?.code === 'invalid_webhook_secret' ||
      response.payload?.error?.code === 'telegram_not_configured',
    `unexpected error code: ${JSON.stringify(response.payload?.error)}`
  );
});

await check('Approvals list plus 404 for an unknown ticket', async () => {
  const list = await call('GET', '/approvals');
  expectOk(list, '/approvals');
  assert.ok(Array.isArray(list.payload.data));

  const response = await call('POST', '/approvals/smoke-missing/approve', {
    body: { edited_reply: 'Smoke test', stock_override: 1 },
  });
  assert.equal(response.status, 404);
  expectError(response, 'approval_not_found');
});

await check('Orders list plus 404 for an unknown order', async () => {
  const list = await call('GET', '/orders');
  expectOk(list, '/orders');
  assert.ok(Array.isArray(list.payload.data));

  const response = await call('POST', '/orders/smoke-missing/dispatch');
  assert.equal(response.status, 404);
  expectError(response, 'order_not_found');
});

await check('Threads list plus 404 for an unknown thread', async () => {
  const list = await call('GET', '/threads');
  expectOk(list, '/threads');
  assert.ok(Array.isArray(list.payload.data));

  const response = await call('GET', '/threads/smoke-missing');
  assert.equal(response.status, 404);
  expectError(response, 'thread_not_found');
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const { name, error } of failures) {
    console.error(`\n${name}\n  ${error instanceof Error ? error.message : String(error)}`);
  }
  process.exit(1);
}
