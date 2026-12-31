import { useEffect, useState } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { Channel, ChannelSettings } from '../types';
import { useShopBot } from '../context/ShopBotContext';
import {
  ApiClientError,
  fetchConfiguration,
  fetchHealth,
  saveChannelsConfiguration,
} from '../lib/api';

interface DraftState {
  threshold: number;
  ownerId: string;
  channels: ChannelSettings['channels'];
}

interface Feedback {
  tone: 'success' | 'error';
  message: string;
}

type ServiceStatus = 'up' | 'down' | 'unknown';

interface HealthState {
  isLoading: boolean;
  api: ServiceStatus;
  database: ServiceStatus;
  detail: string;
}

function draftFromSnapshot(snapshot: {
  confidenceThreshold: number;
  ownerTelegramId: string;
  channels: ChannelSettings['channels'];
}): DraftState {
  return {
    threshold: snapshot.confidenceThreshold,
    ownerId: snapshot.ownerTelegramId,
    channels: snapshot.channels,
  };
}

function describeLoadError(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  return 'Could not load channel configuration from the API.';
}

function describeSaveError(error: unknown): string {
  if (error instanceof ApiClientError) {
    if (error.code === 'validation_error') {
      return 'Could not save configuration. Keep the threshold between 0.50 and 0.99 in steps of 0.01 and the owner Telegram ID between 1 and 64 characters.';
    }
    return error.message;
  }
  return 'Could not save configuration.';
}

function healthTone(status: ServiceStatus): string {
  if (status === 'up') return 'text-success';
  if (status === 'down') return 'text-dark-error';
  return 'text-warning';
}

function healthLabel(status: ServiceStatus, upLabel: string, downLabel: string): string {
  if (status === 'up') return upLabel;
  if (status === 'down') return downLabel;
  return 'Unknown';
}

export function ChannelsView() {
  const { refreshWorkspace } = useShopBot();
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [healthToken, setHealthToken] = useState(0);
  const [health, setHealth] = useState<HealthState>({
    isLoading: true,
    api: 'unknown',
    database: 'unknown',
    detail: 'Checking service health…',
  });

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);
    fetchConfiguration()
      .then((snapshot) => {
        if (cancelled) return;
        setDraft(draftFromSnapshot(snapshot));
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(describeLoadError(error));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  useEffect(() => {
    let cancelled = false;
    setHealth({
      isLoading: true,
      api: 'unknown',
      database: 'unknown',
      detail: 'Checking service health…',
    });
    fetchHealth()
      .then(() => {
        if (cancelled) return;
        setHealth({
          isLoading: false,
          api: 'up',
          database: 'up',
          detail: 'Health check passed.',
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiClientError) {
          if (error.code === 'database_unavailable') {
            setHealth({
              isLoading: false,
              api: 'up',
              database: 'down',
              detail: `API reached, but database health failed: ${error.message}`,
            });
            return;
          }
          if (error.code === 'api_unreachable' || error.code === 'network_error') {
            setHealth({
              isLoading: false,
              api: 'down',
              database: 'unknown',
              detail: error.message,
            });
            return;
          }
          if (error.code === 'proxy_misconfigured') {
            setHealth({
              isLoading: false,
              api: 'unknown',
              database: 'unknown',
              detail: error.message,
            });
            return;
          }
          setHealth({
            isLoading: false,
            api: 'unknown',
            database: 'unknown',
            detail: error.message,
          });
          return;
        }
        setHealth({
          isLoading: false,
          api: 'unknown',
          database: 'unknown',
          detail: 'Could not check API health.',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [healthToken]);

  const channelKeys: Channel[] = ['Messenger', 'Instagram', 'Telegram'];

  const handleReload = () => {
    if (isSaving) return;
    setDraft(null);
    setFeedback(null);
    setLoadError(null);
    setReloadToken((n) => n + 1);
    void refreshWorkspace();
  };

  const toggleChannel = (key: Channel) => {
    if (!draft || isSaving) return;
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            channels: {
              ...prev.channels,
              [key]: { ...prev.channels[key], enabled: !prev.channels[key].enabled },
            },
          }
        : prev
    );
    setFeedback(null);
  };

  const handleSave = async () => {
    if (isSaving || !draft) return;
    const ownerId = draft.ownerId.trim();
    if (!ownerId) {
      setFeedback({ tone: 'error', message: 'Owner Telegram Chat ID cannot be empty.' });
      return;
    }
    if (ownerId.length > 64) {
      setFeedback({
        tone: 'error',
        message: 'Owner Telegram Chat ID must be 64 characters or fewer.',
      });
      return;
    }
    if (!Number.isFinite(draft.threshold) || draft.threshold < 0.5 || draft.threshold > 0.99) {
      setFeedback({
        tone: 'error',
        message: 'Auto-reply threshold must be between 0.50 and 0.99.',
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);
    try {
      const saved = await saveChannelsConfiguration({
        confidenceThreshold: draft.threshold,
        ownerTelegramId: ownerId,
        channels: channelKeys.map((channel) => ({
          channel,
          enabled: draft.channels[channel].enabled,
        })),
      });
      setDraft(draftFromSnapshot(saved));
      await refreshWorkspace();
      setFeedback({ tone: 'success', message: 'Channel configuration saved.' });
    } catch (error) {
      setFeedback({ tone: 'error', message: describeSaveError(error) });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0">
      {/* Top Header */}
      <header className="sticky top-0 z-20 border-b border-dark-outline-variant bg-dark-surface-container-low px-gutter-xl py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-col">
          <h1 className="font-headline text-headline-md text-dark-on-surface">
            Channels &amp; Pipeline Settings
          </h1>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            Confidence gate threshold, owner Telegram ID, and channel toggles saved to PostgreSQL.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={!draft || isSaving}
          className="px-gutter-lg py-gutter-xs rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSaving ? 'Saving…' : 'Save Configuration'}
        </button>
      </header>

      <main id="channels" className="p-gutter-xl flex flex-col gap-gutter-xl">
        {isLoading && !draft && (
          <section
            role="status"
            aria-busy="true"
            className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg font-body text-body-sm text-dark-on-surface-variant"
          >
            Loading channel configuration from the API…
          </section>
        )}

        {!isLoading && !draft && loadError && (
          <section
            role="alert"
            className="rounded-md border border-dark-error bg-dark-error-container p-gutter-lg flex flex-col items-start gap-gutter-sm"
          >
            <h2 className="font-headline text-title-md text-dark-on-error-container">
              Configuration unavailable
            </h2>
            <p className="font-body text-body-sm text-dark-on-error-container">{loadError}</p>
            <button
              type="button"
              onClick={() => setReloadToken((n) => n + 1)}
              disabled={isLoading}
              className="px-gutter-md py-gutter-xs rounded-sm bg-dark-primary-container text-dark-on-primary-container font-label text-label-sm hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {isLoading ? 'Retrying…' : 'Retry'}
            </button>
          </section>
        )}

        {feedback && (
          <p
            role={feedback.tone === 'error' ? 'alert' : 'status'}
            className={`rounded border px-gutter-md py-gutter-sm font-body text-body-sm ${
              feedback.tone === 'error'
                ? 'border-dark-error bg-dark-error-container text-dark-on-error-container'
                : 'border-success bg-success-container text-on-success-container'
            }`}
          >
            {feedback.message}
          </p>
        )}

        {draft && (
          <>
            {/* 3 Channels */}
            <section
              aria-label="Webhook channels"
              className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md"
            >
              {channelKeys.map((key) => {
                const ch = draft.channels[key];
                return (
                  <article
                    key={key}
                    className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-headline text-title-md text-dark-on-surface">
                        {ch.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleChannel(key)}
                        disabled={isSaving}
                        aria-pressed={ch.enabled}
                        className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${
                          ch.enabled
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-dark-surface-container-high text-dark-on-surface-variant border border-dark-outline-variant'
                        }`}
                      >
                        {ch.enabled ? 'Enabled' : 'Paused'}
                      </button>
                    </div>
                    <span className="font-mono text-mono-sm text-dark-on-surface-variant">
                      {ch.webhook}
                    </span>
                    <p className="font-body text-body-sm text-dark-on-surface-variant">
                      {ch.description}
                    </p>
                  </article>
                );
              })}
            </section>

            <p className="rounded bg-dark-surface-container-low border border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-sm text-dark-on-surface-variant">
              Real platform webhooks are not live yet: Messenger, Instagram, and Telegram paths
              return 501 until signature verification is configured. Use Test Webhook to simulate
              an incoming message locally.
            </p>

            {/* Confidence Gate & Service Health */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
              <div className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
                <h2 className="font-headline text-title-md text-dark-on-surface">
                  Confidence Gate (check.sure)
                </h2>

                <div className="flex flex-col gap-gutter-xs">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="conf-threshold"
                      className="font-label text-label-md text-dark-on-surface"
                    >
                      Auto-Reply Threshold
                    </label>
                    <span className="font-mono text-mono-sm text-success tabular-nums">
                      {draft.threshold.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="conf-threshold"
                    type="range"
                    min={0.5}
                    max={0.99}
                    step={0.01}
                    value={draft.threshold}
                    disabled={isSaving}
                    onChange={(e) => {
                      setDraft((prev) =>
                        prev ? { ...prev, threshold: Number.parseFloat(e.target.value) } : prev
                      );
                      setFeedback(null);
                    }}
                    className="w-full accent-dark-primary cursor-pointer disabled:opacity-60"
                  />
                  <p className="font-body text-body-sm text-dark-on-surface-variant">
                    Replies scoring below {draft.threshold.toFixed(2)}, matching stock of 1 or
                    less, or matching no product escalate to Owner Approvals.
                  </p>
                </div>

                <div className="flex flex-col gap-gutter-xs pt-gutter-sm border-t border-dark-outline-variant">
                  <label
                    htmlFor="owner-tg-id"
                    className="font-label text-label-md text-dark-on-surface"
                  >
                    Shop Owner Telegram Chat ID
                  </label>
                  <input
                    id="owner-tg-id"
                    type="text"
                    value={draft.ownerId}
                    disabled={isSaving}
                    onChange={(e) => {
                      setDraft((prev) => (prev ? { ...prev, ownerId: e.target.value } : prev));
                      setFeedback(null);
                    }}
                    className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container-low border border-dark-outline-variant text-dark-on-surface font-mono text-mono-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
                  />
                </div>

                <div className="pt-gutter-sm border-t border-dark-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
                  <span className="font-body text-body-sm text-dark-on-surface-variant">
                    Discard unsaved drafts and reload saved configuration
                  </span>
                  <button
                    type="button"
                    onClick={handleReload}
                    disabled={isSaving || isLoading}
                    className="inline-flex items-center gap-1.5 px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface hover:border-dark-primary font-label text-label-sm cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{isLoading ? 'Reloading…' : 'Reload from Server'}</span>
                  </button>
                </div>
              </div>

              <div className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <h2 className="font-headline text-title-md text-dark-on-surface">
                    Services Health
                  </h2>
                  <button
                    type="button"
                    onClick={() => setHealthToken((n) => n + 1)}
                    disabled={health.isLoading}
                    className="inline-flex items-center gap-1.5 px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface hover:border-dark-primary font-label text-label-sm cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{health.isLoading ? 'Checking…' : 'Recheck'}</span>
                  </button>
                </div>

                <div className="flex flex-col gap-gutter-sm">
                  <div className="flex items-center justify-between gap-gutter-sm py-gutter-xs border-b border-dark-outline-variant">
                    <span className="font-mono text-mono-sm text-dark-on-surface">
                      apps/web (Next.js console)
                    </span>
                    <span className="font-mono text-mono-sm text-success text-right">
                      Port 3000 · Serving
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-gutter-sm py-gutter-xs border-b border-dark-outline-variant">
                    <span className="font-mono text-mono-sm text-dark-on-surface">
                      apps/api (Express + Drizzle)
                    </span>
                    <span className={`font-mono text-mono-sm text-right ${healthTone(health.api)}`}>
                      {health.isLoading
                        ? 'Checking…'
                        : `Port 4141 · ${healthLabel(health.api, 'Up', 'Unreachable')}`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-gutter-sm py-gutter-xs border-b border-dark-outline-variant">
                    <span className="font-mono text-mono-sm text-dark-on-surface">
                      services/ai_worker (FastAPI)
                    </span>
                    <span className="font-mono text-mono-sm text-dark-on-surface-variant text-right">
                      Scaffold only · Not wired
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-gutter-sm py-gutter-xs">
                    <span className="font-mono text-mono-sm text-dark-on-surface">
                      packages/db (PostgreSQL 17)
                    </span>
                    <span
                      className={`font-mono text-mono-sm text-right ${healthTone(health.database)}`}
                    >
                      {health.isLoading
                        ? 'Checking…'
                        : `Health check · ${healthLabel(health.database, 'Up', 'Down')}`}
                    </span>
                  </div>
                </div>

                <p className="font-body text-body-sm text-dark-on-surface-variant">
                  {health.detail}
                </p>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
