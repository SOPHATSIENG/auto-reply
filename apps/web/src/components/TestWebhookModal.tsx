import { FormEvent, useRef, useState } from 'react';
import { X, Zap } from 'lucide-react';
import { Channel, PageId } from '../types';
import { useShopBot, WebhookSimulationResult } from '../context/ShopBotContext';
import { ApiClientError } from '../lib/api';

interface TestWebhookModalProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (page: PageId) => void;
  onSelectThread: (threadId: string) => void;
}

const PRESETS: { label: string; customer: string; channel: Channel; inputType: 'Text' | 'Voice 0:09' | 'Photo' | 'Voice + Photo'; message: string }[] = [
  {
    label: 'Khmer Voice (MX Master 3)',
    customer: 'Davin',
    channel: 'Messenger',
    inputType: 'Voice 0:09',
    message: 'បង មានម៉ៅឥតខ្សែ MX Master 3 អត់?',
  },
  {
    label: 'Low-Stock / Uncertain (Sony XM5)',
    customer: 'Malis',
    channel: 'Instagram',
    inputType: 'Photo',
    message: 'Is Sony WH-1000XM5 Silver available for pickup tonight?',
  },
  {
    label: 'Out-of-Stock (Cable Tray)',
    customer: 'Bora',
    channel: 'Telegram',
    inputType: 'Text',
    message: 'Do you have the under desk cable tray in stock?',
  },
];

function describeSimulationError(error: unknown): string {
  if (error instanceof ApiClientError) {
    if (error.code === 'duplicate_unresolved') {
      return 'The API has already received this message id, but the original thread could not be found. Send the message with a new message id.';
    }
    if (error.code === 'validation_error') {
      return 'Check the customer name and message text, then try again.';
    }
    return error.message;
  }
  return 'Could not run the webhook simulation.';
}

export function TestWebhookModal({
  open,
  onClose,
  onNavigate,
  onSelectThread,
}: TestWebhookModalProps) {
  const { simulateWebhook, state } = useShopBot();
  const [customer, setCustomer] = useState('Davin');
  const [channel, setChannel] = useState<Channel>('Messenger');
  const [inputType, setInputType] = useState<'Text' | 'Voice 0:09' | 'Photo' | 'Voice + Photo'>(
    'Voice 0:09'
  );
  const [message, setMessage] = useState('បង មានម៉ៅឥតខ្សែ MX Master 3 អត់?');
  const [result, setResult] = useState<WebhookSimulationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const requestSeq = useRef(0);

  if (!open) return null;

  const resetModal = () => {
    requestSeq.current += 1;
    setIsRunning(false);
    setResult(null);
    setError(null);
  };

  const closeModal = () => {
    resetModal();
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isRunning) return;
    const cleanCustomer = customer.trim();
    const cleanMessage = message.trim();
    if (!cleanCustomer || !cleanMessage) {
      setError('Enter a customer name and a message.');
      return;
    }

    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    setIsRunning(true);
    setError(null);
    setResult(null);
    try {
      const res = await simulateWebhook({
        customer: cleanCustomer,
        channel,
        inputType,
        message: cleanMessage,
      });
      if (seq !== requestSeq.current) return;
      setResult(res);
    } catch (err) {
      if (seq !== requestSeq.current) return;
      setError(describeSimulationError(err));
    } finally {
      if (seq === requestSeq.current) setIsRunning(false);
    }
  };

  const applyPreset = (p: (typeof PRESETS)[number]) => {
    if (isRunning) return;
    setCustomer(p.customer);
    setChannel(p.channel);
    setInputType(p.inputType);
    setMessage(p.message);
    setResult(null);
    setError(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="webhook-modal-title"
    >
      <div className="w-full max-w-xl max-h-[calc(100vh-2rem)] overflow-y-auto rounded-md bg-dark-surface-container-low border border-dark-outline-variant p-gutter-xl flex flex-col gap-gutter-lg">
        <div className="flex items-start justify-between gap-4 border-b border-dark-outline-variant pb-gutter-sm">
          <div className="flex flex-col gap-gutter-xs">
            <h2
              id="webhook-modal-title"
              className="font-headline text-headline-md text-dark-on-surface flex items-center gap-2"
            >
              <Zap className="w-5 h-5 text-dark-primary" />
              <span>Simulate Incoming Webhook</span>
            </h2>
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              Runs the simulator against your saved Catalog, Synonyms, and confidence threshold (
              {state.settings.confidenceThreshold.toFixed(2)}) in the API.
            </p>
          </div>
          <button
            type="button"
            onClick={closeModal}
            aria-label="Close modal"
            className="p-1.5 rounded text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-dark-surface-container cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap gap-gutter-xs">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => applyPreset(p)}
              disabled={isRunning}
              className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface-variant hover:text-dark-on-surface hover:border-dark-primary font-label text-label-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {p.label}
            </button>
          ))}
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-gutter-md">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-dark-on-surface-variant">
                Customer
              </span>
              <input
                type="text"
                value={customer}
                maxLength={120}
                disabled={isRunning}
                onChange={(e) => setCustomer(e.target.value)}
                className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface font-body text-body-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-dark-on-surface-variant">Channel</span>
              <select
                value={channel}
                disabled={isRunning}
                onChange={(e) => setChannel(e.target.value as Channel)}
                className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface font-body text-body-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
              >
                <option value="Messenger">Messenger</option>
                <option value="Instagram">Instagram</option>
                <option value="Telegram">Telegram</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-dark-on-surface-variant">Input</span>
              <select
                value={inputType}
                disabled={isRunning}
                onChange={(e) =>
                  setInputType(
                    e.target.value as 'Text' | 'Voice 0:09' | 'Photo' | 'Voice + Photo'
                  )
                }
                className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface font-body text-body-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
              >
                <option value="Text">Text</option>
                <option value="Voice 0:09">Voice 0:09</option>
                <option value="Photo">Photo</option>
                <option value="Voice + Photo">Voice + Photo</option>
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-dark-on-surface-variant">
              Customer Message (Khmer or English)
            </span>
            <textarea
              rows={2}
              value={message}
              maxLength={2000}
              disabled={isRunning}
              onChange={(e) => setMessage(e.target.value)}
              className="khmer-text px-gutter-md py-gutter-sm rounded bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface font-body text-body-md focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
            />
          </label>

          <div className="flex items-center justify-end gap-gutter-sm">
            <button
              type="button"
              onClick={closeModal}
              className="px-gutter-md py-gutter-xs rounded bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface font-label text-label-md cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={isRunning}
              className="inline-flex items-center gap-gutter-xs px-gutter-lg py-gutter-xs rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:opacity-90 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Zap className="w-4 h-4" />
              <span>{isRunning ? 'Running…' : 'Run Pipeline'}</span>
            </button>
          </div>
        </form>

        {error && (
          <p
            role="alert"
            className="rounded-sm border border-dark-error bg-dark-error-container px-gutter-sm py-gutter-xs font-body text-body-sm text-dark-on-error-container"
          >
            {error}
          </p>
        )}

        {result && (
          <div
            role="status"
            className={`rounded bg-dark-surface-container border p-gutter-md flex flex-col gap-gutter-sm ${
              result.routedTo === 'auto-reply' ? 'border-success' : 'border-warning'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`font-label text-label-md ${
                  result.routedTo === 'auto-reply' ? 'text-success' : 'text-warning'
                }`}
              >
                {result.routedTo === 'auto-reply'
                  ? 'Auto-reply recorded in thread'
                  : 'Escalated to Owner Approvals'}
              </span>
              <span className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                Score {result.confidence.toFixed(2)} ·{' '}
                {result.matchedProduct ? result.matchedProduct.sku : 'UNMATCHED'}
              </span>
            </div>
            {result.deduplicated && (
              <p className="rounded-sm border border-warning bg-warning-container px-gutter-sm py-gutter-xs font-body text-body-sm text-on-warning-container">
                Duplicate message detected — no new thread, approval, or counter change was
                recorded. Showing the existing result.
              </p>
            )}
            <p className="khmer-text text-body-sm text-dark-on-surface">{result.replyText}</p>
            <div className="flex flex-wrap gap-gutter-xs pt-1">
              <button
                type="button"
                onClick={() => {
                  onSelectThread(result.threadId);
                  closeModal();
                  onNavigate('inbox');
                }}
                className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface font-label text-label-sm hover:border-dark-primary cursor-pointer"
              >
                View in Live Inbox
              </button>
              {result.routedTo === 'ask-owner' && (
                <button
                  type="button"
                  onClick={() => {
                    closeModal();
                    onNavigate('approvals');
                  }}
                  className="px-gutter-sm py-gutter-xs rounded-sm bg-warning-container text-on-warning-container font-label text-label-sm cursor-pointer"
                >
                  Open Owner Approvals
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
