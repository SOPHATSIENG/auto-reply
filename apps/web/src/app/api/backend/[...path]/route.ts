import type { NextRequest } from 'next/server';
import { readServerEnv } from '@/lib/server_env';

// Same-origin proxy: the browser never sees API_WRITE_TOKEN. Only the Next.js server attaches it
// when forwarding to the Express API.
function resolveApiBaseUrl(): string {
  return (
    readServerEnv('API_INTERNAL_URL') ??
    readServerEnv('NEXT_PUBLIC_API_URL') ??
    'http://localhost:4141'
  ).replace(/\/+$/, '');
}

type AllowedMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const SAFE_SEGMENT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
// Allow headroom for approval photo upload (20s) plus text fallback (10s) and DB commit.
const PROXY_TIMEOUT_MS = 35_000;

function noStore(init: ResponseInit = {}): ResponseInit {
  return {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      'Cache-Control': 'no-store',
    },
  };
}

function errorResponse(status: number, code: string, message: string): Response {
  return Response.json(
    { data: null, error: { code, message }, meta: {} },
    noStore({ status })
  );
}

async function forward(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
  method: AllowedMethod
): Promise<Response> {
  const token = readServerEnv('API_WRITE_TOKEN');
  if (!token) {
    return errorResponse(
      500,
      'proxy_misconfigured',
      'API_WRITE_TOKEN is not configured on the Next.js server.'
    );
  }

  const { path } = await context.params;
  if (!Array.isArray(path) || path.length === 0) {
    return errorResponse(400, 'invalid_path', 'A backend path is required.');
  }
  if (path.some((segment) => !SAFE_SEGMENT_PATTERN.test(segment))) {
    return errorResponse(400, 'invalid_path', 'The backend path contains an invalid segment.');
  }

  const search = request.nextUrl.search;
  const targetUrl = `${resolveApiBaseUrl()}/${path.map(encodeURIComponent).join('/')}${search}`;

  let body: string | undefined;
  if (method !== 'GET' && method !== 'DELETE') {
    body = await request.text();
  } else if (method === 'DELETE') {
    body = undefined;
  }

  const upstreamHeaders: Record<string, string> = {
    Accept: 'application/json',
    'X-API-Key': token,
  };
  if (body !== undefined && body.length > 0) {
    upstreamHeaders['Content-Type'] = 'application/json';
  }

  let upstream: Response;
  try {
    upstream = await fetch(targetUrl, {
      method,
      headers: upstreamHeaders,
      body: body !== undefined && body.length > 0 ? body : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
    });
  } catch {
    return errorResponse(
      503,
      'api_unreachable',
      'Cannot reach the Shop Bot API. Make sure the API server is running on port 4141.'
    );
  }

  const contentType = upstream.headers.get('content-type') ?? 'application/json';
  const text = await upstream.text();
  return new Response(
    text,
    noStore({ status: upstream.status, headers: { 'Content-Type': contentType } })
  );
}

export function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  return forward(request, context, 'GET');
}

export function POST(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  return forward(request, context, 'POST');
}

export function PUT(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  return forward(request, context, 'PUT');
}

export function PATCH(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  return forward(request, context, 'PATCH');
}

export function DELETE(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  return forward(request, context, 'DELETE');
}
