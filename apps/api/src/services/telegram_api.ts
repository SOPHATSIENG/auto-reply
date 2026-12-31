import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TELEGRAM_API_BASE_URL = 'https://api.telegram.org';
const SEND_TIMEOUT_MS = 10_000;
const CHAT_ACTION_TIMEOUT_MS = 4_000;
const DOWNLOAD_TIMEOUT_MS = 20_000;
// Bot API getFile serves files up to 20 MB; voice notes are far smaller.
const MAX_VOICE_BYTES = 12 * 1024 * 1024;
const MAX_UPLOAD_PHOTO_BYTES = 5 * 1024 * 1024;
const TELEGRAM_CAPTION_LIMIT = 1024;
const IMAGE_DATA_URL_PATTERN = /^data:(image\/(png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/;
const WEB_PUBLIC_DIR = fileURLToPath(new URL('../../../web/public', import.meta.url));
const API_PRIVATE_DIR = fileURLToPath(new URL('../../private', import.meta.url));
const REPO_ROOT_DIR = fileURLToPath(new URL('../../../..', import.meta.url));

export type TelegramSendResult =
  | { status: 'sent'; messageId: number }
  | { status: 'failed'; reason: string };

export type TelegramFileResult =
  | { status: 'ok'; bytes: Uint8Array }
  | { status: 'failed'; reason: string };

export type TelegramWebhookDeleteResult =
  | { status: 'ok' }
  | { status: 'failed'; reason: string };

export type TelegramUpdatesResult =
  | { status: 'ok'; updates: unknown[] }
  | { status: 'failed'; reason: string; errorCode?: number; aborted?: boolean };

interface TelegramApiResponse {
  ok?: boolean;
  error_code?: number;
  description?: string;
  result?: { message_id?: number; file_path?: string };
}

interface TelegramUpdatesApiResponse {
  ok?: boolean;
  error_code?: number;
  description?: string;
  result?: unknown;
}

/**
 * Deletes any active Telegram webhook so long polling (getUpdates) can receive updates.
 * Never throws and never includes the bot token in the returned reason.
 */
export async function deleteTelegramWebhook(
  botToken: string,
  options: { dropPendingUpdates?: boolean } = {}
): Promise<TelegramWebhookDeleteResult> {
  let response: Response;
  try {
    response = await fetch(`${TELEGRAM_API_BASE_URL}/bot${botToken}/deleteWebhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ drop_pending_updates: options.dropPendingUpdates ?? false }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch {
    return { status: 'failed', reason: 'network_error' };
  }

  let payload: TelegramApiResponse = {};
  try {
    payload = (await response.json()) as TelegramApiResponse;
  } catch {
    return { status: 'failed', reason: `http_${response.status}` };
  }

  if (!response.ok || payload.ok !== true) {
    const reason = typeof payload.description === 'string' ? payload.description : 'delete_webhook_failed';
    return { status: 'failed', reason: reason.slice(0, 200) };
  }

  return { status: 'ok' };
}

/**
 * Fetches updates using Telegram long polling (getUpdates).
 * Never throws and never includes the bot token in the returned reason.
 */
export async function fetchTelegramUpdates(options: {
  botToken: string;
  offset?: number;
  timeoutSeconds?: number;
  signal?: AbortSignal;
}): Promise<TelegramUpdatesResult> {
  const timeoutSeconds = options.timeoutSeconds ?? 25;
  const timeoutSignal = AbortSignal.timeout((timeoutSeconds + 15) * 1000);
  const combinedSignal = options.signal
    ? AbortSignal.any([options.signal, timeoutSignal])
    : timeoutSignal;

  let response: Response;
  try {
    response = await fetch(`${TELEGRAM_API_BASE_URL}/bot${options.botToken}/getUpdates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(options.offset !== undefined ? { offset: options.offset } : {}),
        timeout: timeoutSeconds,
        allowed_updates: ['message'],
      }),
      signal: combinedSignal,
    });
  } catch {
    if (options.signal?.aborted) {
      return { status: 'failed', reason: 'aborted', aborted: true };
    }
    return { status: 'failed', reason: 'network_error' };
  }

  let payload: TelegramUpdatesApiResponse = {};
  try {
    payload = (await response.json()) as TelegramUpdatesApiResponse;
  } catch {
    return { status: 'failed', reason: `http_${response.status}`, errorCode: response.status };
  }

  if (!response.ok || payload.ok !== true) {
    const reason = typeof payload.description === 'string' ? payload.description : 'get_updates_failed';
    const errorCode = typeof payload.error_code === 'number' ? payload.error_code : response.status;
    return { status: 'failed', reason: reason.slice(0, 200), errorCode };
  }

  return {
    status: 'ok',
    updates: Array.isArray(payload.result) ? payload.result : [],
  };
}

/**
 * Sends a lightweight typing indicator so customers see instant feedback while voice notes
 * transcribe or AI matching runs. Never throws and never includes the bot token.
 */
export async function sendTelegramChatAction(
  botToken: string,
  chatId: string | number,
  action: 'typing' | 'upload_photo' = 'typing'
): Promise<void> {
  try {
    await fetch(`${TELEGRAM_API_BASE_URL}/bot${botToken}/sendChatAction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, action }),
      signal: AbortSignal.timeout(CHAT_ACTION_TIMEOUT_MS),
    });
  } catch {
    // Best-effort UX hint; never block replies if Telegram ignores or times out.
  }
}

/**
 * Downloads one Telegram file (voice note) by file_id.
 * Never throws and never includes the bot token in the returned reason.
 */
export async function downloadTelegramFile(
  botToken: string,
  fileId: string
): Promise<TelegramFileResult> {
  let fileResponse: Response;
  try {
    fileResponse = await fetch(
      `${TELEGRAM_API_BASE_URL}/bot${botToken}/getFile?file_id=${encodeURIComponent(fileId)}`,
      { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) }
    );
  } catch {
    return { status: 'failed', reason: 'network_error' };
  }

  let filePayload: TelegramApiResponse = {};
  try {
    filePayload = (await fileResponse.json()) as TelegramApiResponse;
  } catch {
    return { status: 'failed', reason: `http_${fileResponse.status}` };
  }

  const filePath = filePayload.result?.file_path;
  if (!fileResponse.ok || filePayload.ok !== true || typeof filePath !== 'string' || !filePath) {
    return { status: 'failed', reason: 'get_file_failed' };
  }

  let downloadResponse: Response;
  try {
    downloadResponse = await fetch(`${TELEGRAM_API_BASE_URL}/file/bot${botToken}/${filePath}`, {
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
  } catch {
    return { status: 'failed', reason: 'network_error' };
  }

  if (!downloadResponse.ok) return { status: 'failed', reason: `http_${downloadResponse.status}` };

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await downloadResponse.arrayBuffer());
  } catch {
    return { status: 'failed', reason: 'read_failed' };
  }

  if (bytes.byteLength === 0) return { status: 'failed', reason: 'empty_file' };
  if (bytes.byteLength > MAX_VOICE_BYTES) return { status: 'failed', reason: 'file_too_large' };

  return { status: 'ok', bytes };
}

/**
 * Sends one text message through the Telegram Bot API.
 * Never throws and never includes the bot token in the returned reason.
 */
export async function sendTelegramMessage(
  botToken: string,
  chatId: string | number,
  text: string
): Promise<TelegramSendResult> {
  let response: Response;
  try {
    response = await fetch(`${TELEGRAM_API_BASE_URL}/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch {
    return { status: 'failed', reason: 'network_error' };
  }

  let payload: TelegramApiResponse = {};
  try {
    payload = (await response.json()) as TelegramApiResponse;
  } catch {
    return { status: 'failed', reason: `http_${response.status}` };
  }

  if (!response.ok || payload.ok !== true) {
    const reason = typeof payload.description === 'string' ? payload.description : 'send_failed';
    return { status: 'failed', reason: reason.slice(0, 200) };
  }

  const messageId = payload.result?.message_id;
  return { status: 'sent', messageId: typeof messageId === 'number' ? messageId : 0 };
}

function imageMimeType(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

function resolveLocalImagePath(imageUrl: string): string | null {
  const normalized = imageUrl.split('?')[0] ?? imageUrl;
  if (normalized.startsWith('/')) {
    const relative = normalized.replace(/^\/+/, '');
    const resolved = path.resolve(WEB_PUBLIC_DIR, relative);
    const rootWithSep = WEB_PUBLIC_DIR.endsWith(path.sep)
      ? WEB_PUBLIC_DIR
      : `${WEB_PUBLIC_DIR}${path.sep}`;
    return resolved.startsWith(rootWithSep) ? resolved : null;
  }

  const slashNormalized = normalized.replace(/\\/g, '/');
  if (slashNormalized.startsWith('apps/api/private/')) {
    const resolved = path.resolve(REPO_ROOT_DIR, slashNormalized);
    const privateRootWithSep = API_PRIVATE_DIR.endsWith(path.sep)
      ? API_PRIVATE_DIR
      : `${API_PRIVATE_DIR}${path.sep}`;
    return resolved.startsWith(privateRootWithSep) ? resolved : null;
  }

  return null;
}

function parseImageDataUrl(
  imageUrl: string
): { status: 'ok'; bytes: Buffer; mimeType: string; filename: string } | { status: 'failed'; reason: string } | null {
  if (!imageUrl.startsWith('data:')) return null;
  const match = IMAGE_DATA_URL_PATTERN.exec(imageUrl);
  if (!match) return { status: 'failed', reason: 'invalid_image_data_url' };
  const rawMime = match[1] ?? 'image/png';
  const base64 = match[3] ?? '';
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.byteLength === 0) return { status: 'failed', reason: 'empty_image' };
  if (bytes.byteLength > MAX_UPLOAD_PHOTO_BYTES) {
    return { status: 'failed', reason: 'image_too_large' };
  }
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  return { status: 'ok', bytes, mimeType, filename: `reply-image.${ext}` };
}

/**
 * Sends a photo with caption via the Telegram Bot API.
 * Supports pasted image data URLs ("data:image/...;base64,..."), local public images
 * ("/assets/images/..."), private QR images ("apps/api/private/..."), and http(s) URLs.
 * Never throws and never includes the bot token in the returned reason.
 */
export async function sendTelegramPhoto(options: {
  botToken: string;
  chatId: string | number;
  caption: string;
  imageUrl: string;
}): Promise<TelegramSendResult> {
  const caption = options.caption.slice(0, TELEGRAM_CAPTION_LIMIT);
  let response: Response;

  try {
    const dataUrl = parseImageDataUrl(options.imageUrl);
    if (dataUrl) {
      if (dataUrl.status === 'failed') return dataUrl;
      const form = new FormData();
      form.append('chat_id', String(options.chatId));
      form.append('caption', caption);
      form.append(
        'photo',
        new Blob([new Uint8Array(dataUrl.bytes)], { type: dataUrl.mimeType }),
        dataUrl.filename
      );
      response = await fetch(`${TELEGRAM_API_BASE_URL}/bot${options.botToken}/sendPhoto`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      });
    } else if (/^https?:\/\//i.test(options.imageUrl)) {
      response = await fetch(`${TELEGRAM_API_BASE_URL}/bot${options.botToken}/sendPhoto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: options.chatId,
          photo: options.imageUrl,
          caption,
        }),
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      });
    } else {
      const localPath = resolveLocalImagePath(options.imageUrl);
      if (!localPath) return { status: 'failed', reason: 'invalid_image_path' };

      let bytes: Buffer;
      try {
        bytes = await readFile(localPath);
      } catch {
        return { status: 'failed', reason: 'image_not_found' };
      }

      const form = new FormData();
      form.append('chat_id', String(options.chatId));
      form.append('caption', caption);
      form.append(
        'photo',
        new Blob([new Uint8Array(bytes)], { type: imageMimeType(localPath) }),
        path.basename(localPath)
      );
      response = await fetch(`${TELEGRAM_API_BASE_URL}/bot${options.botToken}/sendPhoto`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      });
    }
  } catch {
    return { status: 'failed', reason: 'network_error' };
  }

  let payload: TelegramApiResponse = {};
  try {
    payload = (await response.json()) as TelegramApiResponse;
  } catch {
    return { status: 'failed', reason: `http_${response.status}` };
  }

  if (!response.ok || payload.ok !== true) {
    const reason = typeof payload.description === 'string' ? payload.description : 'send_photo_failed';
    return { status: 'failed', reason: reason.slice(0, 200) };
  }

  const messageId = payload.result?.message_id;
  return { status: 'sent', messageId: typeof messageId === 'number' ? messageId : 0 };
}

export type TelegramReplyDeliveryMeta = {
  reply_sent: boolean;
  photo_sent?: boolean;
  telegram_message_id?: number;
  reply_error?: string;
};

/**
 * Delivers an owner reply to a Telegram thread when a bot token and chat_id exist.
 * When imageUrl is provided, sends the product photo with caption first and falls back to text.
 * Never throws; DB persistence has already committed before this runs.
 */
export async function deliverTelegramThreadReply(options: {
  botToken: string | undefined;
  channel: string;
  threadId: string;
  text: string;
  imageUrl?: string | null;
  resolveChatId: (threadId: string) => Promise<string | null>;
}): Promise<TelegramReplyDeliveryMeta> {
  if (options.channel !== 'Telegram') return { reply_sent: false };
  if (!options.botToken) return { reply_sent: false, reply_error: 'telegram_not_configured' };

  const chatId = await options.resolveChatId(options.threadId);
  if (!chatId) return { reply_sent: false, reply_error: 'telegram_chat_id_missing' };

  let photoSent = false;
  let sendResult: TelegramSendResult;
  if (options.imageUrl) {
    const photoResult = await sendTelegramPhoto({
      botToken: options.botToken,
      chatId,
      caption: options.text,
      imageUrl: options.imageUrl,
    });
    if (photoResult.status === 'sent') {
      photoSent = true;
      sendResult = photoResult;
    } else {
      sendResult = await sendTelegramMessage(options.botToken, chatId, options.text);
    }
  } else {
    sendResult = await sendTelegramMessage(options.botToken, chatId, options.text);
  }

  if (sendResult.status === 'failed') {
    return {
      reply_sent: false,
      ...(options.imageUrl ? { photo_sent: false } : {}),
      reply_error: sendResult.reason,
    };
  }
  return {
    reply_sent: true,
    ...(options.imageUrl ? { photo_sent: photoSent } : {}),
    telegram_message_id: sendResult.messageId,
  };
}
