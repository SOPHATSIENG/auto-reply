import { ChangeEvent, ClipboardEvent, useEffect, useRef, useState } from 'react';
import { ImagePlus, PackageX, Send, X } from 'lucide-react';
import { ApprovalTicket } from '../types';
import { useShopBot } from '../context/ShopBotContext';
import { ApiClientError } from '../lib/api';

const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

interface AttachedImage {
  dataUrl: string;
  name: string;
}

interface ApprovalsViewProps {
  selectedTicketId: string | null;
  onSelectTicket: (id: string) => void;
}

type ApprovalAction = 'approve' | 'oos';

interface Feedback {
  tone: 'success' | 'error';
  message: string;
}

function describeActionError(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError) return error.message;
  return fallback;
}

function ticketStatusLine(ticket: ApprovalTicket): string {
  if (ticket.status === 'pending') return `Pending Owner · ${ticket.timeAgo}`;
  if (ticket.status === 'approved') return `Approved · reply saved locally · ${ticket.timeAgo}`;
  return `Marked Out of Stock · ${ticket.timeAgo}`;
}

export function ApprovalsView({ selectedTicketId, onSelectTicket }: ApprovalsViewProps) {
  const { state, approveTicket, markTicketOutOfStock, refreshWorkspace } = useShopBot();

  const activeTicket =
    state.approvals.find((t) => t.id === selectedTicketId) ?? state.approvals[0];
  const activeTicketId = activeTicket?.id ?? null;
  const threshold = state.settings.confidenceThreshold;

  const [draftReply, setDraftReply] = useState(activeTicket?.draftReply ?? '');
  const [stockOverride, setStockOverride] = useState(activeTicket?.stockQty ?? 0);
  const [suggestedSku, setSuggestedSku] = useState('');
  const [attachedImage, setAttachedImage] = useState<AttachedImage | null>(null);
  const [pendingAction, setPendingAction] = useState<ApprovalAction | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Reset drafts and feedback only when the selected ticket changes. A workspace refresh after
  // an action keeps the same ticket id, so its success or conflict feedback stays visible.
  useEffect(() => {
    if (!activeTicket) return;
    setDraftReply(activeTicket.draftReply);
    const liveProduct = state.products.find((p) => p.sku === activeTicket.matchedSku);
    setStockOverride(liveProduct ? liveProduct.qty : activeTicket.stockQty);
    setSuggestedSku('');
    setAttachedImage(null);
    setPendingAction(null);
    setFeedback(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTicketId]);

  if (!activeTicket) {
    return (
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 border-b border-dark-outline-variant bg-dark-surface-container-low px-gutter-xl py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex flex-col">
            <h1 className="font-headline text-headline-md text-dark-on-surface">
              Owner Approvals (ask.owner)
            </h1>
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              Escalated tickets stay in the local PostgreSQL queue until an owner resolves them.
            </p>
          </div>
        </header>
        <main id="approvals" className="p-gutter-xl">
          <p className="font-body text-body-md text-dark-on-surface-variant">
            Auto-reply mode is active. Incoming messages are answered directly without admin
            approval, and pending tickets are hidden.
          </p>
        </main>
      </div>
    );
  }

  const isResolved = activeTicket.status !== 'pending';
  const isBusy = pendingAction !== null;
  const matchedProduct = activeTicket.matchedSku
    ? (state.products.find((p) => p.sku === activeTicket.matchedSku) ?? null)
    : null;
  const hasMatchedProduct = activeTicket.matchedSku.trim().length > 0;
  const inStockAlternatives = [...state.products]
    .filter((p) => p.qty > 0 && p.sku !== activeTicket.matchedSku)
    .sort((a, b) => a.price - b.price);

  const handleInsertProduct = (sku: string) => {
    setSuggestedSku(sku);
    const product = state.products.find((p) => p.sku === sku);
    if (!product) return;
    const suggestionLine = activeTicket.isKhmer
      ? `បងអាចមើល ${product.name} តម្លៃ $${product.price.toFixed(2)} (សល់ ${product.qty} ក្នុងស្តុក)។ ${product.deliveryNote}`
      : `You can check ${product.name} at $${product.price.toFixed(2)} (${product.qty} in stock). ${product.deliveryNote}`;
    setDraftReply((prev) => (prev.trim().length > 0 ? `${prev.trim()}\n${suggestionLine}` : suggestionLine));
    setFeedback(null);
  };

  const handleConflictOrError = async (error: unknown, fallback: string): Promise<void> => {
    if (error instanceof ApiClientError && error.code === 'approval_already_resolved') {
      setFeedback({
        tone: 'error',
        message: 'This ticket was already resolved on the server. Loaded the latest state.',
      });
      await refreshWorkspace();
      return;
    }
    if (error instanceof ApiClientError && error.code === 'approval_not_found') {
      setFeedback({
        tone: 'error',
        message: 'This ticket no longer exists on the server. Loaded the latest queue.',
      });
      await refreshWorkspace();
      return;
    }
    if (error instanceof ApiClientError && error.code === 'validation_error') {
      setFeedback({
        tone: 'error',
        message:
          'Could not save the approval. Keep the reply between 1 and 2000 characters and the stock override a whole number of 0 or more.',
      });
      return;
    }
    setFeedback({ tone: 'error', message: describeActionError(error, fallback) });
  };

  const readImageFile = (file: File, sourceLabel: string) => {
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setFeedback({ tone: 'error', message: 'Only PNG, JPEG, or WebP images can be attached.' });
      return;
    }
    if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
      setFeedback({ tone: 'error', message: 'Image must be between 1 byte and 5 MB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachedImage({
          dataUrl: reader.result,
          name: file.name || sourceLabel,
        });
        setFeedback(null);
      }
    };
    reader.onerror = () => {
      setFeedback({ tone: 'error', message: 'Could not read the selected image.' });
    };
    reader.readAsDataURL(file);
  };

  const handlePaste = (e: ClipboardEvent<HTMLElement>) => {
    if (isResolved || isBusy) return;
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageItem = items.find((item) => item.kind === 'file' && item.type.startsWith('image/'));
    if (!imageItem) return;
    const file = imageItem.getAsFile();
    if (!file) return;
    e.preventDefault();
    readImageFile(file, 'Pasted image');
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    readImageFile(file, file.name || 'Uploaded image');
  };

  const handleApprove = async () => {
    if (isResolved || isBusy) return;
    const cleanReply = draftReply.trim();
    if (!cleanReply) {
      setFeedback({ tone: 'error', message: 'Reply text cannot be empty.' });
      return;
    }
    if (!Number.isInteger(stockOverride) || stockOverride < 0) {
      setFeedback({
        tone: 'error',
        message: 'Stock override must be a whole number of 0 or more.',
      });
      return;
    }

    setPendingAction('approve');
    setFeedback(null);
    try {
      const sentWithImage = Boolean(attachedImage);
      const resolution = await approveTicket(
        activeTicket.id,
        cleanReply,
        stockOverride,
        attachedImage?.dataUrl
      );
      setDraftReply(resolution.approval.draftReply);
      setStockOverride(resolution.approval.stockQty);
      setAttachedImage(null);
      setFeedback({
        tone: 'success',
        message: hasMatchedProduct
          ? `Ticket #${activeTicket.id} approved. Stock set to ${resolution.approval.stockQty} and the owner reply${sentWithImage ? ' + image' : ''} was saved${activeTicket.channel === 'Telegram' ? ' (sent to Telegram when configured)' : ''}.`
          : `Ticket #${activeTicket.id} approved and the owner reply${sentWithImage ? ' + image' : ''} was saved${activeTicket.channel === 'Telegram' ? ' (sent to Telegram when configured)' : ''}.`,
      });
    } catch (error) {
      await handleConflictOrError(error, 'Could not approve the ticket.');
    } finally {
      setPendingAction(null);
    }
  };

  const handleOos = async () => {
    if (isResolved || isBusy) return;
    setPendingAction('oos');
    setFeedback(null);
    try {
      const resolution = await markTicketOutOfStock(activeTicket.id);
      setDraftReply(resolution.approval.draftReply);
      setStockOverride(0);
      setFeedback({
        tone: 'success',
        message: `Ticket #${activeTicket.id} marked out of stock. Product stock set to 0 and the out-of-stock reply was added to the local thread store.`,
      });
    } catch (error) {
      await handleConflictOrError(error, 'Could not mark the ticket out of stock.');
    } finally {
      setPendingAction(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0">
      {/* Top Header */}
      <header className="sticky top-0 z-20 border-b border-dark-outline-variant bg-dark-surface-container-low px-gutter-xl py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-col">
          <h1 className="font-headline text-headline-md text-dark-on-surface">
            Owner Approvals (ask.owner)
          </h1>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            Escalated tickets (below {threshold.toFixed(2)} confidence, low stock, or no product
            match) resolved in PostgreSQL. Telegram replies are sent via Bot API when configured.
          </p>
        </div>

        <div className="flex items-center gap-gutter-sm">
          <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface-variant font-label text-label-sm whitespace-nowrap">
            <Send className="w-3.5 h-3.5" />
            <span>Telegram live · Messenger &amp; Instagram local</span>
          </span>
        </div>
      </header>

      {/* Approvals Split Workspace */}
      <main
        id="approvals"
        className="p-gutter-xl grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-start"
      >
        {/* Left 5 Cols: Ticket Queue */}
        <section aria-label="Approval ticket queue" className="xl:col-span-5 flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-title-md text-dark-on-surface">Escalation Queue</h2>
            <span className="font-mono text-mono-sm text-dark-on-surface-variant">
              owner_approvals
            </span>
          </div>

          <div className="flex flex-col gap-gutter-sm">
            {state.approvals.map((ticket) => {
              const isSelected = ticket.id === activeTicket.id;
              return (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => onSelectTicket(ticket.id)}
                  className={`w-full text-left rounded-md p-gutter-md flex flex-col gap-gutter-xs transition-colors duration-150 cursor-pointer ${
                    isSelected
                      ? 'bg-dark-surface-container-high border border-warning'
                      : 'bg-dark-surface-container border border-dark-outline-variant hover:border-warning'
                  }`}
                >
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <span className="font-label text-label-lg text-dark-on-surface">
                      #{ticket.id} · {ticket.customer} ({ticket.channel})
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
                  </div>
                  <p
                    className={`${
                      ticket.isKhmer ? 'khmer-text' : 'font-body'
                    } text-body-sm text-dark-on-surface-variant`}
                  >
                    {ticket.customerSummary}
                  </p>
                  <span
                    className={`font-mono text-label-sm ${
                      ticket.status === 'oos'
                        ? 'text-dark-error'
                        : ticket.status === 'pending'
                          ? 'text-warning'
                          : 'text-success'
                    }`}
                  >
                    {ticketStatusLine(ticket)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right 7 Cols: Ticket Inspector */}
        <section
          aria-label="Ticket inspector"
          onPaste={handlePaste}
          className="xl:col-span-7 rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-lg"
        >
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm pb-gutter-md border-b border-dark-outline-variant">
            <div className="flex flex-col gap-gutter-xs">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <h2 className="font-headline text-title-md text-dark-on-surface">
                  Ticket #{activeTicket.id} · {activeTicket.customer}
                </h2>
                <span
                  className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${
                    activeTicket.status === 'oos'
                      ? 'bg-dark-error-container text-dark-on-error-container'
                      : activeTicket.status === 'pending'
                        ? 'bg-warning-container text-on-warning-container'
                        : 'bg-success-container text-on-success-container'
                  }`}
                >
                  {activeTicket.status === 'pending'
                    ? 'Pending Owner'
                    : activeTicket.status === 'approved'
                      ? 'Approved'
                      : 'Out of Stock'}
                </span>
              </div>
              <span className="font-mono text-mono-sm text-dark-on-surface-variant">
                Channel: {activeTicket.channel} · Confidence: {activeTicket.confidence.toFixed(2)}{' '}
                · Threshold: {threshold.toFixed(2)}
              </span>
            </div>
            <span className="font-mono text-mono-sm text-info">Step 5 -&gt; Step 6</span>
          </div>

          {/* Customer Inquiry + Matched Catalog */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <div className="rounded bg-dark-surface-container-low border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-dark-on-surface-variant">
                Customer Message
              </span>
              <p
                className={`${
                  activeTicket.isKhmer ? 'khmer-text' : 'font-body'
                } text-body-md text-dark-on-surface`}
              >
                &ldquo;{activeTicket.customerMessage}&rdquo;
              </p>
            </div>

            <div className="rounded bg-dark-surface-container-low border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-dark-on-surface-variant">
                PostgreSQL Stock Match (shop.match)
              </span>
              {hasMatchedProduct ? (
                <>
                  <p className="font-label text-label-md text-dark-on-surface">
                    {matchedProduct?.name ?? activeTicket.matchedLabel} · $
                    {(matchedProduct?.price ?? activeTicket.matchedPrice).toFixed(2)}
                  </p>
                  <div className="flex items-center gap-gutter-sm pt-gutter-xs">
                    <label
                      htmlFor="stock-override"
                      className="font-label text-label-sm text-dark-on-surface-variant"
                    >
                      Update stock_qty:
                    </label>
                    <input
                      id="stock-override"
                      type="number"
                      min={0}
                      step={1}
                      disabled={isResolved || isBusy}
                      value={Number.isFinite(stockOverride) ? stockOverride : ''}
                      onChange={(e) => {
                        const parsed = Number(e.target.value);
                        setStockOverride(Number.isFinite(parsed) ? parsed : Number.NaN);
                        setFeedback(null);
                      }}
                      className="w-20 px-gutter-sm py-gutter-xs rounded-sm bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface font-mono text-mono-sm tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
                    />
                  </div>
                </>
              ) : (
                <>
                  <p className="font-label text-label-md text-warning">
                    No exact SKU matched
                  </p>
                  <p className="font-body text-body-sm text-dark-on-surface-variant">
                    Reply directly or insert an in-stock alternative from your live catalog below.
                  </p>
                </>
              )}
            </div>
          </div>

          {!isResolved && inStockAlternatives.length > 0 && (
            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="suggest-product"
                className="font-label text-label-sm text-dark-on-surface-variant"
              >
                Insert live catalog alternative (sorted lowest price first)
              </label>
              <select
                id="suggest-product"
                value={suggestedSku}
                disabled={isBusy}
                onChange={(e) => {
                  if (e.target.value) handleInsertProduct(e.target.value);
                }}
                className="w-full rounded bg-dark-surface-container-low border border-dark-outline-variant px-gutter-md py-gutter-sm font-body text-body-sm text-dark-on-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
              >
                <option value="">Choose a product to insert into the reply…</option>
                {inStockAlternatives.map((product) => (
                  <option key={product.sku} value={product.sku}>
                    {product.name} · ${product.price.toFixed(2)} · {product.qty} in stock
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Editable Bilingual Reply */}
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
              <label
                htmlFor="draft-reply"
                className="font-label text-label-md text-dark-on-surface"
              >
                Draft Bilingual Reply (reply.write)
              </label>
              {!isResolved && (
                <div className="flex items-center gap-gutter-xs">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleFileChange}
                    className="hidden"
                    aria-label="Upload reply image"
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-gutter-sm py-1 rounded-sm border border-dark-outline-variant bg-dark-surface-container-low text-dark-on-surface font-label text-label-sm hover:border-dark-primary transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-50"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>{attachedImage ? 'Replace Image' : 'Attach Image'}</span>
                  </button>
                </div>
              )}
            </div>
            <textarea
              id="draft-reply"
              rows={4}
              maxLength={2000}
              disabled={isResolved || isBusy}
              value={draftReply}
              onChange={(e) => {
                setDraftReply(e.target.value);
                setFeedback(null);
              }}
              className="w-full rounded bg-dark-surface-container-low border border-dark-outline-variant p-gutter-md khmer-text text-body-md text-dark-on-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-60"
            />
            {!isResolved && (
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                Paste an image directly (Ctrl+V) or upload PNG/JPG/WebP (max 5 MB) to send with this
                reply.
                {activeTicket.badgeText === 'ABA / KHQR' && !attachedImage
                  ? ' Leave empty to send the default shop ABA/KHQR image.'
                  : ''}
              </p>
            )}
            {attachedImage && (
              <div className="flex items-center justify-between gap-gutter-md rounded border border-dark-primary bg-dark-surface-container-low p-gutter-sm">
                <div className="flex items-center gap-gutter-sm min-w-0">
                  <img
                    src={attachedImage.dataUrl}
                    alt="Attached reply preview"
                    className="w-16 h-16 shrink-0 rounded-sm bg-dark-surface-container object-contain border border-dark-outline-variant"
                  />
                  <div className="flex flex-col min-w-0">
                    <span className="font-label text-label-sm text-dark-on-surface truncate">
                      {attachedImage.name}
                    </span>
                    <span className="font-mono text-label-sm text-success">
                      Ready to send with reply
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setAttachedImage(null)}
                  aria-label="Remove attached image"
                  className="p-1.5 rounded-sm text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-dark-surface-container transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {isResolved && (
            <p className="rounded-sm border border-dark-outline-variant bg-dark-surface-container-low px-gutter-sm py-gutter-xs font-body text-body-sm text-dark-on-surface-variant">
              This ticket is already resolved and read-only. Select another pending ticket or
              simulate a new message.
            </p>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col gap-gutter-sm pt-gutter-sm border-t border-dark-outline-variant">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => void handleApprove()}
                disabled={isResolved || isBusy}
                className="inline-flex items-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:opacity-90 transition-opacity duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Send className="w-4 h-4" />
                <span>{pendingAction === 'approve' ? 'Approving…' : 'Approve & Save Reply'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleOos()}
                disabled={isResolved || isBusy || !hasMatchedProduct}
                title={
                  hasMatchedProduct
                    ? 'Set product stock to 0 and reply out of stock'
                    : 'No product SKU is linked to this ticket'
                }
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-dark-error-container text-dark-on-error-container font-label text-label-md hover:opacity-90 transition-opacity duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <PackageX className="w-4 h-4" />
                <span>{pendingAction === 'oos' ? 'Marking…' : 'Mark Out of Stock'}</span>
              </button>
            </div>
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
        </section>
      </main>
    </div>
  );
}
