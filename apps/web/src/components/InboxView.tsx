import { FormEvent, useEffect, useRef, useState } from 'react';
import { ImageIcon, Play, Trash2 } from 'lucide-react';
import { useShopBot } from '../context/ShopBotContext';
import { ApiClientError } from '../lib/api';
import type { Channel } from '../types';
import { ProductThumb } from './ProductThumb';

type ChannelFilter = 'All' | Channel;
const CHANNEL_FILTERS: ChannelFilter[] = ['All', 'Telegram', 'Messenger', 'Instagram'];

interface InboxViewProps {
  selectedThreadId: string | null;
  onSelectThread: (id: string) => void;
}

interface Feedback {
  tone: 'success' | 'error';
  message: string;
}

function describeSendError(error: unknown): string {
  if (error instanceof ApiClientError) {
    if (error.code === 'thread_not_found') {
      return 'This thread no longer exists on the server. Loaded the latest inbox.';
    }
    if (error.code === 'validation_error') {
      return 'Reply text must be between 1 and 2000 characters.';
    }
    return error.message;
  }
  return 'Could not save the manual reply.';
}

export function InboxView({ selectedThreadId, onSelectThread }: InboxViewProps) {
  const {
    state,
    isRealtimeConnected,
    sendManualReply,
    deleteThread,
    refreshThreads,
    refreshWorkspace,
  } = useShopBot();
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('All');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [threadListError, setThreadListError] = useState<string | null>(null);
  const [manualText, setManualText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const filteredThreads = state.threads.filter((t) => {
    if (channelFilter !== 'All' && t.channel !== channelFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      t.customer.toLowerCase().includes(q) ||
      t.summary.toLowerCase().includes(q) ||
      t.channel.toLowerCase().includes(q) ||
      t.matchedSku.toLowerCase().includes(q)
    );
  });

  const handleConfirmDelete = async (threadId: string) => {
    if (deletingId) return;
    setDeletingId(threadId);
    setThreadListError(null);
    try {
      await deleteThread(threadId);
      setConfirmDeleteId(null);
    } catch (error) {
      setThreadListError(
        error instanceof ApiClientError ? error.message : 'Could not delete this chat.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const activeThread =
    state.threads.find((t) => t.id === selectedThreadId) ?? filteredThreads[0] ?? state.threads[0];
  const activeThreadId = activeThread?.id ?? null;

  // Clear feedback when switching threads; a workspace refresh after sending keeps the same
  // thread id so the save confirmation stays visible.
  useEffect(() => {
    setFeedback(null);
  }, [activeThreadId]);

  const messageCount = activeThread?.messages.length ?? 0;
  useEffect(() => {
    const el = messagesEndRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [activeThreadId, messageCount]);

  // Fallback poll only while Socket.IO is disconnected so the inbox stays fresh without redundant
  // requests when real-time push is active.
  useEffect(() => {
    if (isRealtimeConnected) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshThreads();
      }
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [isRealtimeConnected, refreshThreads]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeThread || isSending) return;
    const cleanText = manualText.trim();
    if (!cleanText) {
      setFeedback({ tone: 'error', message: 'Reply text cannot be empty.' });
      return;
    }

    setIsSending(true);
    setFeedback(null);
    try {
      await sendManualReply(activeThread.id, cleanText);
      setManualText('');
      setFeedback({ tone: 'success', message: 'Reply saved to the thread.' });
    } catch (error) {
      setFeedback({ tone: 'error', message: describeSendError(error) });
      if (error instanceof ApiClientError && error.code === 'thread_not_found') {
        await refreshWorkspace();
      }
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 xl:h-full xl:min-h-0 xl:overflow-hidden">
      {/* Top Header */}
      <header className="sticky top-0 z-20 shrink-0 border-b border-dark-outline-variant bg-dark-surface-container-low px-gutter-xl py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-col">
          <h1 className="font-headline text-headline-md text-dark-on-surface">
            Live Omnichannel Inbox
          </h1>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            Local PostgreSQL threads from Messenger, Instagram &amp; Telegram simulations with the
            stored pipeline trace.
          </p>
        </div>

        <div className="flex items-center gap-gutter-sm">
          <span
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-1.5 px-gutter-sm py-gutter-xs rounded-full border font-label text-label-sm whitespace-nowrap ${
              isRealtimeConnected
                ? 'bg-success-container border-success text-on-success-container'
                : 'bg-dark-surface-container-high border-dark-outline-variant text-warning'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isRealtimeConnected ? 'bg-success' : 'bg-warning'
              }`}
              aria-hidden="true"
            />
            {isRealtimeConnected ? 'Live' : 'Reconnecting…'}
          </span>
          <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface-variant font-label text-label-sm whitespace-nowrap">
            Telegram live · Messenger &amp; Instagram simulated
          </span>
        </div>
      </header>

      {/* 3-Column Inbox Workspace */}
      <main
        id="inbox"
        className="flex-1 grid grid-cols-1 xl:grid-cols-12 xl:min-h-0 xl:overflow-hidden"
      >
        {/* Thread List (3 Cols) */}
        <section
          aria-label="Customer threads"
          className="xl:col-span-3 xl:min-h-0 xl:overflow-hidden border-b xl:border-b-0 xl:border-r border-dark-outline-variant bg-dark-surface-container-low p-gutter-md flex flex-col gap-gutter-sm"
        >
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Filter threads"
            placeholder="Search customer or SKU..."
            className="w-full shrink-0 px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface placeholder:text-dark-on-surface-variant font-body text-body-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary"
          />

          <div
            role="group"
            aria-label="Filter by channel"
            className="flex flex-wrap gap-1.5 shrink-0"
          >
            {CHANNEL_FILTERS.map((filter) => {
              const isSelected = channelFilter === filter;
              return (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setChannelFilter(filter)}
                  className={`px-2 py-0.5 rounded-full font-label text-label-sm border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-dark-primary-container text-dark-on-primary-container border-dark-primary'
                      : 'bg-dark-surface-container text-dark-on-surface-variant border-dark-outline-variant hover:border-dark-primary'
                  }`}
                >
                  {filter}
                </button>
              );
            })}
          </div>

          {threadListError && (
            <p
              role="alert"
              className="rounded-sm border border-dark-error bg-dark-error-container px-gutter-sm py-gutter-xs font-body text-body-sm text-dark-on-error-container shrink-0"
            >
              {threadListError}
            </p>
          )}

          <div className="flex flex-col gap-gutter-xs max-h-60 xl:max-h-none xl:flex-1 xl:min-h-0 overflow-y-auto pr-1">
            {filteredThreads.map((thread) => {
              const active = thread.id === activeThread?.id;
              const isConfirming = confirmDeleteId === thread.id;
              const isDeleting = deletingId === thread.id;
              return (
                <div
                  key={thread.id}
                  className={`w-full rounded flex items-stretch gap-1 transition-colors duration-150 ${
                    active
                      ? 'bg-dark-surface-container-high border border-dark-primary'
                      : 'bg-dark-surface-container border border-transparent hover:border-dark-outline-variant'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectThread(thread.id)}
                    className="flex-1 min-w-0 text-left p-gutter-sm flex flex-col gap-gutter-xs cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-md text-dark-on-surface truncate">
                        {thread.customer}
                      </span>
                      <span
                        className={`font-label text-label-sm whitespace-nowrap ${
                          thread.channel === 'Instagram' ? 'text-dark-tertiary' : 'text-info'
                        }`}
                      >
                        {thread.channel}
                      </span>
                    </div>
                    <p className="khmer-text text-body-sm text-dark-on-surface-variant truncate">
                      {thread.summary}
                    </p>
                  </button>

                  {isConfirming ? (
                    <div className="flex items-center gap-1 pr-2 shrink-0">
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => void handleConfirmDelete(thread.id)}
                        className="px-2 py-1 rounded-sm bg-dark-error text-dark-on-error font-label text-label-sm cursor-pointer disabled:opacity-50"
                      >
                        {isDeleting ? '…' : 'Delete'}
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 rounded-sm border border-dark-outline-variant text-dark-on-surface-variant font-label text-label-sm cursor-pointer disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(thread.id)}
                      aria-label={`Delete chat with ${thread.customer}`}
                      title={`Delete chat with ${thread.customer}`}
                      className="px-2 text-dark-on-surface-variant hover:text-dark-error transition-colors cursor-pointer shrink-0 flex items-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
            {state.threads.length === 0 && (
              <p className="p-gutter-sm font-body text-body-sm text-dark-on-surface-variant">
                No threads yet. Send a Test Webhook to simulate an incoming customer message.
              </p>
            )}
            {state.threads.length > 0 && filteredThreads.length === 0 && (
              <p className="p-gutter-sm font-body text-body-sm text-dark-on-surface-variant">
                No threads match your search.
              </p>
            )}
          </div>
        </section>

        {/* Conversation Timeline (6 Cols) */}
        <section
          aria-label="Active conversation"
          className="xl:col-span-6 xl:min-h-0 xl:overflow-hidden p-gutter-lg flex flex-col gap-gutter-md"
        >
          {activeThread ? (
            <>
              <div className="flex-1 flex flex-col gap-gutter-md min-h-0 overflow-hidden">
                <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 pb-gutter-sm border-b border-dark-outline-variant">
                  <div className="flex items-center gap-gutter-sm">
                    <span className="font-headline text-title-md text-dark-on-surface">
                      {activeThread.customer}
                    </span>
                    <span className="font-mono text-mono-sm text-info">
                      {activeThread.threadId}
                    </span>
                  </div>
                  <span className="font-label text-label-sm tabular-nums text-success">
                    {activeThread.status === 'Pending Owner' ? 'Auto-Replied' : activeThread.status}{' '}
                    ({Math.round(activeThread.confidence * 100)}%)
                  </span>
                </div>

                {/* Messages */}
                <div
                  ref={messagesEndRef}
                  className="flex flex-col gap-gutter-md max-h-[60vh] xl:max-h-none flex-1 min-h-0 overflow-y-auto pr-2"
                >
                  {activeThread.messages.map((msg) => {
                    if (msg.sender === 'customer') {
                      return (
                        <div
                          key={msg.id}
                          className="flex flex-col gap-gutter-xs items-start max-w-md"
                        >
                          <span className="font-label text-label-sm text-dark-on-surface-variant">
                            Customer · {activeThread.channel} · {msg.timestamp}
                          </span>
                          <div className="w-full rounded bg-dark-surface-container-high border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
                            {msg.isVoice && (
                              <div className="flex items-center gap-gutter-sm px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container border border-dark-outline-variant">
                                <Play className="w-4 h-4 text-dark-primary shrink-0" />
                                <span className="font-mono text-label-sm text-warning">
                                  Voice note transcript · playback not wired
                                </span>
                                <span className="font-mono text-mono-sm text-dark-on-surface-variant ml-auto tabular-nums">
                                  {msg.voiceDuration ?? '0:12'}
                                </span>
                              </div>
                            )}
                            {msg.isPhoto && (
                              <div className="inline-flex items-center gap-1.5 text-info font-mono text-label-sm">
                                <ImageIcon className="w-3.5 h-3.5" />
                                <span>Photo attachment on file · OCR not wired</span>
                              </div>
                            )}
                            <p className="khmer-text text-body-md text-dark-on-surface">
                              {msg.text}
                            </p>
                          </div>
                        </div>
                      );
                    }

                    const isOwner = msg.sender === 'owner';
                    return (
                      <div
                        key={msg.id}
                        className="flex flex-col gap-gutter-xs items-end self-end max-w-md w-full"
                      >
                        <span
                          className={`font-label text-label-sm ${
                            isOwner ? 'text-success' : 'text-info'
                          }`}
                        >
                          {isOwner ? 'Shop Owner' : 'Shop Bot'} ({msg.pipelineTag ?? 'send'}) ·{' '}
                          {msg.timestamp}
                        </span>
                        <div
                          className={`w-full rounded bg-dark-surface-container border p-gutter-md flex flex-col gap-gutter-sm ${
                            isOwner ? 'border-success' : 'border-dark-primary'
                          }`}
                        >
                          <p className="khmer-text text-body-md text-dark-on-surface">
                            {msg.text}
                          </p>
                          {msg.skuCard && (
                            <div className="flex items-center gap-gutter-md rounded-sm bg-dark-surface-container-low p-gutter-sm border border-dark-outline-variant">
                              <ProductThumb
                                src={msg.skuCard.image}
                                alt={msg.skuCard.name}
                                className="w-16 h-12"
                              />
                              <div className="flex flex-col min-w-0">
                                <span className="font-label text-label-md text-dark-on-surface truncate">
                                  {msg.skuCard.name}
                                </span>
                                <span className="font-mono text-label-sm text-success tabular-nums">
                                  {msg.skuCard.qty} in stock · ${msg.skuCard.price.toFixed(2)}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Manual Reply Bar */}
              <div className="shrink-0 flex flex-col gap-gutter-sm pt-gutter-md border-t border-dark-outline-variant">
                <form onSubmit={(e) => void handleSend(e)} className="flex items-center gap-gutter-sm">
                  <input
                    type="text"
                    value={manualText}
                    maxLength={2000}
                    disabled={isSending}
                    onChange={(e) => {
                      setManualText(e.target.value);
                      setFeedback(null);
                    }}
                    aria-label={`Save manual reply to ${activeThread.customer}`}
                    placeholder={`Save a manual follow-up for ${activeThread.channel}...`}
                    className="flex-1 px-gutter-md py-gutter-sm rounded bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface placeholder:text-dark-on-surface-variant font-body text-body-md focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={isSending}
                    className="px-gutter-lg py-gutter-sm rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:opacity-90 transition-opacity duration-150 whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSending ? 'Saving…' : 'Save Reply'}
                  </button>
                </form>
                <p className="font-body text-body-sm text-dark-on-surface-variant">
                  {activeThread.channel === 'Telegram'
                    ? 'Telegram replies are saved to the thread and sent via the Bot API when configured.'
                    : 'Replies are stored on the local thread only; Messenger/Instagram APIs are not wired.'}
                </p>
                {feedback && (
                  <p
                    role={feedback.tone === 'error' ? 'alert' : 'status'}
                    className={`rounded-sm border px-gutter-sm py-gutter-xs font-body text-body-sm ${
                      feedback.tone === 'error'
                        ? 'border-dark-error bg-dark-error-container text-dark-on-error-container'
                        : 'border-success bg-success-container text-on-success-container'
                    }`}
                  >
                    {feedback.message}
                  </p>
                )}
              </div>
            </>
          ) : (
            <p className="font-body text-body-md text-dark-on-surface-variant">
              {state.threads.length === 0
                ? 'No threads yet. Send a Test Webhook to simulate an incoming customer message.'
                : 'Select a conversation thread to inspect messages.'}
            </p>
          )}
        </section>

        {/* AI Pipeline Trace Inspector (3 Cols) */}
        <aside
          aria-label="Pipeline trace"
          className="xl:col-span-3 xl:min-h-0 xl:overflow-y-auto border-t xl:border-t-0 xl:border-l border-dark-outline-variant bg-dark-surface-container-low p-gutter-md flex flex-col gap-gutter-md"
        >
          <h2 className="font-headline text-title-md text-dark-on-surface">AI Pipeline Trace</h2>

          <div className="flex flex-col gap-gutter-sm">
            {(activeThread?.trace ?? []).map((item) => {
              const titleColor =
                item.tone === 'success'
                  ? 'text-success'
                  : item.tone === 'primary'
                    ? 'text-dark-primary'
                    : item.tone === 'info'
                      ? 'text-info'
                      : 'text-warning';
              const borderColor =
                item.tone === 'success' ? 'border-success' : 'border-dark-outline-variant';

              return (
                <div
                  key={item.step}
                  className={`rounded bg-dark-surface-container border ${borderColor} p-gutter-sm flex flex-col gap-gutter-xs`}
                >
                  <span className={`font-mono text-mono-sm ${titleColor}`}>{item.step}</span>
                  <span
                    className={`font-body text-body-sm ${
                      item.tone === 'success'
                        ? 'text-dark-on-surface'
                        : 'text-dark-on-surface-variant'
                    }`}
                  >
                    {item.detail}
                  </span>
                </div>
              );
            })}
          </div>
        </aside>
      </main>
    </div>
  );
}
