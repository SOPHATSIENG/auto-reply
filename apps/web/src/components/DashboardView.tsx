import { useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Cpu,
  Gauge,
  Headphones,
  MessageCircle,
  MessageSquareText,
  Send,
  Zap,
} from 'lucide-react';
import { Channel, PageId } from '../types';
import { useShopBot } from '../context/ShopBotContext';
import { ApiClientError } from '../lib/api';
import { ProductThumb } from './ProductThumb';

interface DashboardViewProps {
  onNavigate: (page: PageId) => void;
  onOpenWebhookModal: () => void;
  onSelectThread: (threadId: string) => void;
  onSelectTicket: (ticketId: string) => void;
}

type ChannelFilter = 'all' | Channel;

type ApprovalAction = 'approve' | 'oos';

interface PendingApprovalAction {
  ticketId: string;
  action: ApprovalAction;
}

interface ApprovalFeedback {
  tone: 'success' | 'error';
  message: string;
}

function describeApprovalError(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError) return error.message;
  return fallback;
}

export function DashboardView({
  onNavigate,
  onOpenWebhookModal,
  onSelectThread,
  onSelectTicket,
}: DashboardViewProps) {
  const { state, pendingCount, approveTicket, markTicketOutOfStock, refreshWorkspace } =
    useShopBot();
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('all');
  const [pendingApproval, setPendingApproval] = useState<PendingApprovalAction | null>(null);
  const [approvalFeedback, setApprovalFeedback] = useState<ApprovalFeedback | null>(null);

  const handleApproveTicket = async (ticketId: string, draftReply: string) => {
    if (pendingApproval) return;
    const ticket = state.approvals.find((item) => item.id === ticketId);
    if (!ticket) return;
    const liveProduct = state.products.find((product) => product.sku === ticket.matchedSku);
    const stockOverride = liveProduct ? liveProduct.qty : ticket.stockQty;
    setPendingApproval({ ticketId, action: 'approve' });
    setApprovalFeedback(null);
    try {
      const resolution = await approveTicket(ticketId, draftReply, stockOverride);
      setApprovalFeedback({
        tone: 'success',
        message: `Approved ${resolution.approval.customer}'s ticket. Stock set to ${resolution.approval.stockQty} and the reply was saved to the local thread store.`,
      });
    } catch (error) {
      if (
        error instanceof ApiClientError &&
        (error.code === 'approval_already_resolved' || error.code === 'approval_not_found')
      ) {
        setApprovalFeedback({
          tone: 'error',
          message:
            error.code === 'approval_already_resolved'
              ? 'That ticket was already resolved on the server. Loaded the latest queue.'
              : 'That ticket no longer exists on the server. Loaded the latest queue.',
        });
        await refreshWorkspace();
      } else {
        setApprovalFeedback({
          tone: 'error',
          message: describeApprovalError(error, 'Could not approve the ticket.'),
        });
      }
    } finally {
      setPendingApproval(null);
    }
  };

  const handleMarkOutOfStock = async (ticketId: string) => {
    if (pendingApproval) return;
    setPendingApproval({ ticketId, action: 'oos' });
    setApprovalFeedback(null);
    try {
      const resolution = await markTicketOutOfStock(ticketId);
      setApprovalFeedback({
        tone: 'success',
        message: `Marked ${resolution.approval.customer}'s ticket out of stock. Product stock set to 0 and the out-of-stock reply was saved to the local thread store.`,
      });
    } catch (error) {
      if (
        error instanceof ApiClientError &&
        (error.code === 'approval_already_resolved' || error.code === 'approval_not_found')
      ) {
        setApprovalFeedback({
          tone: 'error',
          message:
            error.code === 'approval_already_resolved'
              ? 'That ticket was already resolved on the server. Loaded the latest queue.'
              : 'That ticket no longer exists on the server. Loaded the latest queue.',
        });
        await refreshWorkspace();
      } else {
        setApprovalFeedback({
          tone: 'error',
          message: describeApprovalError(error, 'Could not mark the ticket out of stock.'),
        });
      }
    } finally {
      setPendingApproval(null);
    }
  };

  const filteredThreads =
    channelFilter === 'all'
      ? state.threads
      : state.threads.filter((t) => t.channel === channelFilter);

  const visibleApprovals = state.approvals.slice(0, 2);
  const autoRate =
    state.messagesTodayBase > 0
      ? ((state.autoRepliedBase / state.messagesTodayBase) * 100).toFixed(1)
      : '0.0';

  const featuredSku = state.products.find((p) => p.sku === 'MX-MASTER-3') ?? state.products[0];
  const secondarySkus = state.products.filter((p) => p.sku !== featuredSku?.sku).slice(0, 3);

  const filterOptions: { value: ChannelFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'Messenger', label: 'Messenger' },
    { value: 'Instagram', label: 'Instagram' },
    { value: 'Telegram', label: 'Telegram' },
  ];

  return (
    <div className="flex-1 flex flex-col min-w-0">
      {/* Top Header */}
      <header className="sticky top-0 z-20 border-b border-dark-outline-variant bg-dark-surface-container-low px-gutter-xl py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-col">
          <h1 className="font-headline text-headline-md text-dark-on-surface">
            Operations Dashboard
          </h1>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            Local demo counters, owner approval queue, and live PostgreSQL stock.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          {/* Channel Filter Segmented Control */}
          <div className="inline-flex items-center p-1 rounded bg-dark-surface-container border border-dark-outline-variant gap-gutter-xs">
            {filterOptions.map((opt) => {
              const active = channelFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setChannelFilter(opt.value)}
                  className={`px-gutter-sm py-gutter-xs rounded-sm font-label text-label-sm transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-dark-primary-container text-dark-on-primary-container'
                      : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenWebhookModal}
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:opacity-90 transition-opacity duration-150 whitespace-nowrap cursor-pointer"
          >
            <Zap className="w-4 h-4" />
            <span>Test Webhook</span>
          </button>
        </div>
      </header>

      {/* Dashboard Content */}
      <main id="overview" className="p-gutter-xl flex flex-col gap-gutter-xl">
        {/* 4 KPI Cards */}
        <section
          aria-label="Key metrics"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md"
        >
          <article className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md text-dark-on-surface-variant">
                Messages Today
              </span>
              <MessageSquareText className="w-[18px] h-[18px] text-info" />
            </div>
            <span className="font-headline text-display-md text-dark-on-surface tabular-nums">
              {state.messagesTodayBase}
            </span>
            <span className="font-label text-label-sm text-dark-on-surface-variant">
              Local demo counter
            </span>
          </article>

          <article className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md text-dark-on-surface-variant">
                Auto-Replied (&gt;= {state.settings.confidenceThreshold.toFixed(2)})
              </span>
              <CheckCircle2 className="w-[18px] h-[18px] text-success" />
            </div>
            <span className="font-headline text-display-md text-dark-on-surface tabular-nums">
              {state.autoRepliedBase}
            </span>
            <span className="font-label text-label-sm text-dark-on-surface-variant">
              {autoRate}% automation rate
            </span>
          </article>

          <article
            className={`rounded-md bg-dark-surface-container border p-gutter-lg flex flex-col gap-gutter-xs ${
              pendingCount > 0 ? 'border-warning' : 'border-dark-outline-variant'
            }`}
          >
            <div className="flex items-center justify-between">
              <span
                className={`font-label text-label-md ${
                  pendingCount > 0 ? 'text-warning' : 'text-dark-on-surface-variant'
                }`}
              >
                Pending Owner Check
              </span>
              <Headphones
                className={`w-[18px] h-[18px] ${
                  pendingCount > 0 ? 'text-warning' : 'text-dark-on-surface-variant'
                }`}
              />
            </div>
            <span className="font-headline text-display-md text-dark-on-surface tabular-nums">
              {pendingCount}
            </span>
            <span className="font-label text-label-sm text-dark-on-surface-variant">
              Local approval queue
            </span>
          </article>

          <article className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md text-dark-on-surface-variant">
                Avg. Response Time
              </span>
              <Gauge className="w-[18px] h-[18px] text-dark-primary" />
            </div>
            <span className="font-headline text-display-md text-dark-on-surface tabular-nums">
              1.8s
            </span>
            <span className="font-label text-label-sm text-dark-on-surface-variant">
              Demo baseline · AI worker not wired
            </span>
          </article>
        </section>

        {/* Main 12-Col Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-start">
          {/* Left 8 Cols */}
          <div className="xl:col-span-8 flex flex-col gap-gutter-xl">
            {/* Pending Owner Approvals */}
            <section id="approvals" className="flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div className="flex items-center gap-gutter-sm">
                  <h2 className="font-headline text-title-md text-dark-on-surface">
                    Pending Owner Approvals
                  </h2>
                  <span className="font-mono text-mono-sm text-warning">ask.owner</span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('approvals')}
                  className="font-body text-body-sm text-dark-primary hover:underline cursor-pointer"
                >
                  Open full queue ({state.approvals.length})
                </button>
              </div>

              {approvalFeedback && (
                <p
                  role={approvalFeedback.tone === 'error' ? 'alert' : 'status'}
                  className={`rounded-sm border px-gutter-sm py-gutter-xs font-body text-body-sm ${
                    approvalFeedback.tone === 'error'
                      ? 'border-dark-error bg-dark-error-container text-dark-on-error-container'
                      : 'border-success bg-success-container text-on-success-container'
                  }`}
                >
                  {approvalFeedback.message}
                </p>
              )}

              {visibleApprovals.length === 0 && (
                <p className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-md font-body text-body-sm text-dark-on-surface-variant">
                  No approval tickets in the queue. Send a Test Webhook to simulate an escalated
                  message.
                </p>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                {visibleApprovals.map((ticket) => {
                  const isPending = ticket.status === 'pending';
                  const borderClass =
                    ticket.status === 'pending'
                      ? 'border-warning'
                      : ticket.status === 'approved'
                        ? 'border-success'
                        : 'border-dark-outline-variant';

                  return (
                    <article
                      key={ticket.id}
                      className={`rounded-md bg-dark-surface-container border ${borderClass} p-gutter-md flex flex-col justify-between gap-gutter-md`}
                    >
                      <div className="flex flex-col gap-gutter-sm">
                        <header className="flex items-center justify-between gap-gutter-sm">
                          <span className="font-label text-label-lg text-dark-on-surface">
                            {ticket.customer} · {ticket.channel}
                          </span>
                          <span
                            className={`px-gutter-xs py-0.5 rounded-full font-mono text-label-sm tabular-nums whitespace-nowrap ${
                              ticket.status === 'pending'
                                ? 'bg-warning-container text-on-warning-container'
                                : ticket.status === 'approved'
                                  ? 'bg-success-container text-on-success-container'
                                  : 'bg-dark-error-container text-dark-on-error-container'
                            }`}
                          >
                            {ticket.badgeText}
                          </span>
                        </header>
                        <p
                          className={`${
                            ticket.isKhmer ? 'khmer-text' : 'font-body'
                          } text-body-sm text-dark-on-surface-variant`}
                        >
                          Customer: &ldquo;{ticket.customerMessage}&rdquo;
                        </p>
                        <div className="rounded-sm bg-dark-surface-container-low p-gutter-sm border border-dark-outline-variant">
                          <span className="font-mono text-label-sm text-info">Draft reply:</span>
                          <p
                            className={`${
                              ticket.isKhmer ? 'khmer-text' : 'font-body'
                            } text-body-sm text-dark-on-surface mt-gutter-xs`}
                          >
                            {ticket.draftReply}
                          </p>
                        </div>
                      </div>

                      <footer>
                        {isPending ? (
                          <div className="flex flex-wrap items-center gap-gutter-xs">
                            <button
                              type="button"
                              onClick={() => void handleApproveTicket(ticket.id, ticket.draftReply)}
                              disabled={pendingApproval !== null}
                              className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-primary-container text-dark-on-primary-container font-label text-label-sm hover:opacity-90 transition-opacity duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              {pendingApproval?.ticketId === ticket.id &&
                              pendingApproval.action === 'approve'
                                ? 'Approving…'
                                : 'Approve & Save'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onSelectTicket(ticket.id);
                                onNavigate('approvals');
                              }}
                              disabled={pendingApproval !== null}
                              className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface font-label text-label-sm hover:bg-dark-surface-container-highest transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              Edit Reply
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleMarkOutOfStock(ticket.id)}
                              disabled={pendingApproval !== null}
                              className="px-gutter-sm py-gutter-xs rounded-sm bg-dark-error-container text-dark-on-error-container font-label text-label-sm hover:opacity-90 transition-opacity duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              {pendingApproval?.ticketId === ticket.id &&
                              pendingApproval.action === 'oos'
                                ? 'Marking…'
                                : 'Out of Stock'}
                            </button>
                          </div>
                        ) : (
                          <span
                            className={`font-label text-label-sm ${
                              ticket.status === 'approved' ? 'text-success' : 'text-dark-error'
                            }`}
                          >
                            {ticket.status === 'approved'
                              ? 'Approved · reply saved locally'
                              : 'Marked Out of Stock'}
                          </span>
                        )}
                      </footer>
                    </article>
                  );
                })}
              </div>
            </section>

            {/* Recent Customer Conversations Table */}
            <section id="conversations" className="flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <h2 className="font-headline text-title-md text-dark-on-surface">
                  Recent Customer Conversations
                </h2>
                <span className="font-body text-body-sm text-dark-on-surface-variant">
                  Deduplicated by messageId
                </span>
              </div>

              <div className="rounded-md bg-dark-surface-container border border-dark-outline-variant overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-dark-outline-variant bg-dark-surface-container-low">
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                        Customer
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                        Channel
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                        Input
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                        Matched SKU
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                        Confidence
                      </th>
                      <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-dark-outline-variant">
                    {filteredThreads.map((thread) => {
                      const pct = Math.round(thread.confidence * 100);
                      const isPending = thread.status === 'Pending Owner';
                      return (
                        <tr
                          key={thread.id}
                          onClick={() => {
                            onSelectThread(thread.id);
                            onNavigate('inbox');
                          }}
                          className="cursor-pointer hover:bg-dark-surface-container-low transition-colors duration-150"
                        >
                          <td className="px-gutter-md py-gutter-sm font-label text-label-md text-dark-on-surface whitespace-nowrap">
                            {thread.customer}
                          </td>
                          <td
                            className={`px-gutter-md py-gutter-sm font-body text-body-sm whitespace-nowrap ${
                              thread.channel === 'Instagram' ? 'text-dark-tertiary' : 'text-info'
                            }`}
                          >
                            {thread.channel}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-dark-on-surface-variant whitespace-nowrap">
                            {thread.inputType}
                          </td>
                          <td className="px-gutter-md py-gutter-sm font-body text-body-sm text-dark-on-surface whitespace-nowrap">
                            {thread.matchedDisplay}
                          </td>
                          <td
                            className={`px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums whitespace-nowrap ${
                              isPending ? 'text-warning' : 'text-success'
                            }`}
                          >
                            {pct}%
                          </td>
                          <td className="px-gutter-md py-gutter-sm whitespace-nowrap">
                            <span
                              className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${
                                isPending
                                  ? 'bg-warning-container text-on-warning-container'
                                  : 'bg-success-container text-on-success-container'
                              }`}
                            >
                              {thread.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredThreads.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-dark-on-surface-variant"
                        >
                          No conversations for {channelFilter}. Send a Test Webhook to simulate one.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* Right 4 Cols */}
          <div className="xl:col-span-4 flex flex-col gap-gutter-xl">
            {/* Channels & Services Health */}
            <section
              id="channels"
              className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-title-md text-dark-on-surface">
                  Channels &amp; Services
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('channels')}
                  className="font-body text-body-sm text-dark-primary hover:underline cursor-pointer"
                >
                  Configure
                </button>
              </div>

              <div className="flex flex-col gap-gutter-sm">
                <div className="flex items-center justify-between py-gutter-xs border-b border-dark-outline-variant">
                  <div className="flex items-center gap-gutter-sm">
                    <MessageCircle className="w-[18px] h-[18px] text-info" />
                    <span className="font-label text-label-md text-dark-on-surface">
                      Messenger Webhook
                    </span>
                  </div>
                  <span
                    className={`font-label text-label-sm ${
                      state.settings.channels.Messenger.enabled
                        ? 'text-success'
                        : 'text-dark-on-surface-variant'
                    }`}
                  >
                    {state.settings.channels.Messenger.enabled ? 'Enabled' : 'Paused'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-gutter-xs border-b border-dark-outline-variant">
                  <div className="flex items-center gap-gutter-sm">
                    <Camera className="w-[18px] h-[18px] text-dark-tertiary" />
                    <span className="font-label text-label-md text-dark-on-surface">
                      Instagram DM API
                    </span>
                  </div>
                  <span
                    className={`font-label text-label-sm ${
                      state.settings.channels.Instagram.enabled
                        ? 'text-success'
                        : 'text-dark-on-surface-variant'
                    }`}
                  >
                    {state.settings.channels.Instagram.enabled ? 'Enabled' : 'Paused'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-gutter-xs border-b border-dark-outline-variant">
                  <div className="flex items-center gap-gutter-sm">
                    <Send className="w-[18px] h-[18px] text-info" />
                    <span className="font-label text-label-md text-dark-on-surface">
                      Telegram Bot + Owner
                    </span>
                  </div>
                  <span
                    className={`font-label text-label-sm ${
                      state.settings.channels.Telegram.enabled
                        ? 'text-success'
                        : 'text-dark-on-surface-variant'
                    }`}
                  >
                    {state.settings.channels.Telegram.enabled ? 'Enabled' : 'Paused'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-gutter-xs">
                  <div className="flex items-center gap-gutter-sm">
                    <Cpu className="w-[18px] h-[18px] text-warning" />
                    <span className="font-label text-label-md text-dark-on-surface">
                      ai_worker (FastAPI)
                    </span>
                  </div>
                  <span className="font-mono text-label-sm text-dark-on-surface-variant">
                    Scaffold only · Not wired
                  </span>
                </div>
              </div>

              <p className="font-body text-body-sm text-dark-on-surface-variant">
                Channel toggles are local configuration. Real platform webhooks return 501 until
                signature verification is implemented; use Test Webhook to simulate messages.
              </p>
            </section>

            {/* Top Matched Inventory */}
            <section
              id="inventory"
              className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-title-md text-dark-on-surface">
                  Top Matched Stock
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('catalog')}
                  className="font-mono text-mono-sm text-dark-on-surface-variant hover:text-dark-primary transition-colors cursor-pointer"
                >
                  PostgreSQL
                </button>
              </div>

              {featuredSku && (
                <button
                  type="button"
                  onClick={() => onNavigate('catalog')}
                  className="rounded bg-dark-surface-container-low border border-dark-outline-variant hover:border-dark-primary p-gutter-sm flex items-center gap-gutter-md text-left transition-colors duration-150 cursor-pointer"
                >
                  <ProductThumb
                    src={featuredSku.image}
                    alt={featuredSku.name}
                    className="w-16 h-12"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="font-label text-label-md text-dark-on-surface truncate">
                      {featuredSku.name.replace(' Mouse', '')}
                    </p>
                    <p
                      className={`font-mono text-mono-sm tabular-nums ${
                        featuredSku.qty === 0
                          ? 'text-dark-error'
                          : featuredSku.qty <= 2
                            ? 'text-warning'
                            : 'text-success'
                      }`}
                    >
                      {featuredSku.qty} units · ${featuredSku.price.toFixed(2)}
                    </p>
                  </div>
                </button>
              )}

              <div className="flex flex-col gap-gutter-xs">
                {secondarySkus.map((sku, idx) => (
                  <div
                    key={sku.sku}
                    className={`flex items-center justify-between py-gutter-xs ${
                      idx < secondarySkus.length - 1
                        ? 'border-b border-dark-outline-variant'
                        : ''
                    }`}
                  >
                    <span className="font-body text-body-sm text-dark-on-surface truncate pr-2">
                      {sku.name}
                    </span>
                    <span
                      className={`font-mono text-mono-sm tabular-nums whitespace-nowrap ${
                        sku.qty === 0
                          ? 'text-dark-error'
                          : sku.qty <= 2
                            ? 'text-warning'
                            : 'text-dark-on-surface-variant'
                      }`}
                    >
                      {sku.qty} {sku.qty === 1 ? 'unit' : 'units'} · ${sku.price.toFixed(0)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
