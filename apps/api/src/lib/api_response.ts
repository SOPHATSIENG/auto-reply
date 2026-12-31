import type { Response } from 'express';

export type ApiMeta = Record<string, unknown>;

export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiEnvelope<T> {
  data: T | null;
  error: ApiErrorPayload | null;
  meta: ApiMeta;
}

export function successEnvelope<T>(data: T, meta: ApiMeta = {}): ApiEnvelope<T> {
  return { data, error: null, meta };
}

export function errorEnvelope(
  code: string,
  message: string,
  details?: unknown
): ApiEnvelope<never> {
  const error: ApiErrorPayload =
    details === undefined ? { code, message } : { code, message, details };
  return { data: null, error, meta: {} };
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  meta: ApiMeta = {},
  status = 200
): void {
  res.status(status).json(successEnvelope(data, meta));
}

export function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: unknown
): void {
  res.status(status).json(errorEnvelope(code, message, details));
}
