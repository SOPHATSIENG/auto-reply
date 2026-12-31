import type { ErrorRequestHandler, RequestHandler } from 'express';
import { sendError } from '../lib/api_response';

export const notFoundHandler: RequestHandler = (req, res) => {
  sendError(res, 404, 'not_found', `Route ${req.method} ${req.path} does not exist.`);
};

function isInvalidJsonError(error: unknown): boolean {
  return (
    error instanceof SyntaxError &&
    'status' in error &&
    typeof error.status === 'number' &&
    error.status === 400
  );
}

function isPayloadTooLargeError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    error.status === 413
  );
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (isInvalidJsonError(error)) {
    sendError(res, 400, 'invalid_json', 'Request body must be valid JSON.');
    return;
  }
  if (isPayloadTooLargeError(error)) {
    sendError(res, 413, 'payload_too_large', 'Request body is too large (max 5 MB image).');
    return;
  }

  const message = error instanceof Error ? error.message : 'Unknown error';
  console.error('Unhandled API error:', message);
  sendError(res, 500, 'internal_error', 'Unexpected server error.');
};
