const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
const OPENAI_TRANSCRIPTION_URL = 'https://api.openai.com/v1/audio/transcriptions';
const TRANSCRIBE_TIMEOUT_MS = 18_000;
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_FALLBACK_MODELS = ['gemini-3-flash-preview', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'];
const FAST_THINKING_BUDGET_MODELS = new Set(['gemini-3-flash-preview']);
const DEFAULT_OPENAI_MODEL = 'whisper-1';

export type TranscriptionProvider = 'gemini' | 'openai';

export interface TranscriptionConfig {
  provider?: TranscriptionProvider;
  geminiApiKey?: string;
  openaiApiKey?: string;
  model?: string;
}

export type TranscriptionResult =
  | { status: 'ok'; text: string; provider: TranscriptionProvider }
  | { status: 'failed'; reason: string }
  | { status: 'not_configured' };

interface ResolvedTranscriptionSettings {
  provider: TranscriptionProvider;
  apiKey: string;
  model: string;
}

// Khmer is the shop's main customer language, so the prompt tells the model to keep Khmer in
// Khmer script instead of transliterating it to Latin letters.
export const TRANSCRIPTION_PROMPT = [
  'Transcribe this customer voice message to text, exactly as spoken.',
  'Rules:',
  '- When the speaker uses Khmer, write the transcript in Khmer script (ភាសាខ្មែរ). Never write Khmer with Latin letters.',
  '- Keep English words, product names, sizes and numbers as spoken.',
  '- Do not translate. Do not summarize. Do not add comments or quotation marks.',
  '- Return only the transcript text. If there is no speech, return an empty string.',
].join('\n');

export function resolveTranscriptionSettings(
  config: TranscriptionConfig = {}
): ResolvedTranscriptionSettings | null {
  const provider =
    config.provider ?? (config.geminiApiKey ? 'gemini' : config.openaiApiKey ? 'openai' : undefined);
  if (!provider) return null;

  const apiKey = provider === 'gemini' ? config.geminiApiKey : config.openaiApiKey;
  if (!apiKey) return null;

  return {
    provider,
    apiKey,
    model: config.model ?? (provider === 'gemini' ? DEFAULT_GEMINI_MODEL : DEFAULT_OPENAI_MODEL),
  };
}

export function isTranscriptionConfigured(config: TranscriptionConfig = {}): boolean {
  return resolveTranscriptionSettings(config) !== null;
}

function cleanTranscript(raw: string): string {
  return raw
    .replace(/^[\s"'`]+/, '')
    .replace(/[\s"'`]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function transcribeWithGemini(
  settings: ResolvedTranscriptionSettings,
  audio: { bytes: Uint8Array; mimeType: string }
): Promise<TranscriptionResult> {
  const body = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: TRANSCRIPTION_PROMPT },
          {
            inlineData: {
              mimeType: audio.mimeType,
              data: Buffer.from(audio.bytes).toString('base64'),
            },
          },
        ],
      },
    ],
    generationConfig: { temperature: 0 },
  };

  // Try the configured model first; fall back to other audio-capable flash models if unavailable,
  // rate-limited, or overloaded for this key/region.
  const candidates = [settings.model, ...GEMINI_FALLBACK_MODELS].filter(
    (model, index, list) => list.indexOf(model) === index
  );

  let lastReason = 'http_404';
  for (const model of candidates) {
    const requestBody = FAST_THINKING_BUDGET_MODELS.has(model)
      ? {
          ...body,
          generationConfig: {
            ...body.generationConfig,
            thinkingConfig: { thinkingBudget: 0 },
          },
        }
      : body;
    let response: Response;
    try {
      response = await fetch(`${GEMINI_ENDPOINT}/${model}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': settings.apiKey,
        },
        body: JSON.stringify(requestBody),
        signal: AbortSignal.timeout(TRANSCRIBE_TIMEOUT_MS),
      });
    } catch {
      lastReason = 'network_error';
      continue;
    }

    if (!response.ok) {
      lastReason = `http_${response.status}`;
      if (response.status === 404 || response.status === 429 || response.status >= 500) continue;
      return { status: 'failed', reason: lastReason };
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return { status: 'failed', reason: 'invalid_json' };
    }

    const candidates2 = (payload as { candidates?: unknown }).candidates;
    if (!Array.isArray(candidates2) || candidates2.length === 0) {
      return { status: 'failed', reason: 'no_candidates' };
    }

    const parts = (candidates2[0] as { content?: { parts?: unknown } }).content?.parts;
    if (!Array.isArray(parts)) return { status: 'failed', reason: 'no_parts' };

    const text = parts
      .map((part) => (typeof (part as { text?: unknown }).text === 'string' ? (part as { text: string }).text : ''))
      .join('');

    return { status: 'ok', text: cleanTranscript(text), provider: 'gemini' };
  }

  return { status: 'failed', reason: lastReason };
}

async function transcribeWithOpenAi(
  settings: ResolvedTranscriptionSettings,
  audio: { bytes: Uint8Array; mimeType: string }
): Promise<TranscriptionResult> {
  const form = new FormData();
  const extension = audio.mimeType.includes('ogg') ? 'ogg' : 'mp3';
  const audioBuffer = audio.bytes.buffer.slice(
    audio.bytes.byteOffset,
    audio.bytes.byteOffset + audio.bytes.byteLength
  ) as ArrayBuffer;
  form.append('file', new Blob([audioBuffer], { type: audio.mimeType }), `voice.${extension}`);
  form.append('model', settings.model);
  form.append('response_format', 'json');

  let response: Response;
  try {
    response = await fetch(OPENAI_TRANSCRIPTION_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${settings.apiKey}` },
      body: form,
      signal: AbortSignal.timeout(TRANSCRIBE_TIMEOUT_MS),
    });
  } catch {
    return { status: 'failed', reason: 'network_error' };
  }

  if (!response.ok) return { status: 'failed', reason: `http_${response.status}` };

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return { status: 'failed', reason: 'invalid_json' };
  }

  const text = (payload as { text?: unknown }).text;
  if (typeof text !== 'string') return { status: 'failed', reason: 'no_text' };

  return { status: 'ok', text: cleanTranscript(text), provider: 'openai' };
}

/**
 * Transcribes one voice note to text. Never throws and never returns the provider key.
 */
export async function transcribeAudio(
  config: TranscriptionConfig,
  audio: { bytes: Uint8Array; mimeType: string }
): Promise<TranscriptionResult> {
  const settings = resolveTranscriptionSettings(config);
  if (!settings) return { status: 'not_configured' };
  if (audio.bytes.byteLength === 0) return { status: 'failed', reason: 'empty_audio' };

  return settings.provider === 'gemini'
    ? transcribeWithGemini(settings, audio)
    : transcribeWithOpenAi(settings, audio);
}
