import { useState } from 'react';
import { CheckCircle2, Truck } from 'lucide-react';
import { OrderStatus } from '../types';
import { useShopBot } from '../context/ShopBotContext';
import { ApiClientError } from '../lib/api';

type OrderFilter = 'all' | OrderStatus;
type OrderPendingAction = 'confirm' | 'dispatch';

interface Feedback {
  tone: 'success' | 'error';
  message: string;
}

function statusBadgeProps(status: OrderStatus) {
  if (status === 'pending') {
    return {
      label: 'Pending Slip',
      className: 'bg-warning-container text-on-warning-container',
    };
  }
  if (status === 'paid') {
    return {
      label: 'Paid · Deducted',
      className: 'bg-success-container text-on-success-container',
    };
  }
  return {
    label: 'Dispatched',
    className: 'bg-info-container text-on-info-container',
  };
}

export function OrdersView() {
  const { state, confirmOrderPayment, dispatchOrder, refreshWorkspace } = useShopBot();
  const [filter, setFilter] = useState<OrderFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(state.orders[0]?.id ?? '');
  const [pendingAction, setPendingAction] = useState<OrderPendingAction | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const totalCount = state.orders.length;
  const pendingCount = state.orders.filter((o) => o.status === 'pending').length;
  const paidCount = state.orders.filter((o) => o.status !== 'pending').length;
  const revenue = state.orders
    .filter((o) => o.status !== 'pending')
    .reduce((sum, o) => sum + o.total, 0);

  const filtered = state.orders.filter((o) => {
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      o.id.toLowerCase().includes(q) ||
      o.customer.toLowerCase().includes(q) ||
      o.sku.toLowerCase().includes(q) ||
      o.product.toLowerCase().includes(q);
    const matchStatus = filter === 'all' || o.status === filter;
    return matchSearch && matchStatus;
  });

  const activeOrder =
    state.orders.find((o) => o.id === selectedId) ?? filtered[0] ?? state.orders[0];

  const liveProduct = activeOrder
    ? state.products.find((p) => p.sku === activeOrder.sku)
    : undefined;
  const stockBefore = activeOrder?.stockDeducted
    ? activeOrder.stockBefore
    : (liveProduct?.qty ?? activeOrder?.stockBefore ?? 0);
  const stockAfter = activeOrder ? Math.max(0, stockBefore - activeOrder.qty) : 0;

  const filterTabs: { value: OrderFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'pending', label: 'Pending Slip' },
    { value: 'paid', label: 'Paid · Deducted' },
    { value: 'dispatched', label: 'Dispatched' },
  ];

  const isBusy = pendingAction !== null;

  const handleOrderError = async (error: unknown, fallback: string): Promise<void> => {
    if (error instanceof ApiClientError && error.code === 'order_already_dispatched') {
      setFeedback({
        tone: 'error',
        message: 'This order was already dispatched on the server. Loaded the latest orders.',
      });
      await refreshWorkspace();
      return;
    }
    if (error instanceof ApiClientError && error.code === 'order_not_found') {
      setFeedback({
        tone: 'error',
        message: 'This order no longer exists on the server. Loaded the latest orders.',
      });
      await refreshWorkspace();
      return;
    }
    if (error instanceof ApiClientError && error.code === 'validation_error') {
      setFeedback({
        tone: 'error',
        message: 'The order update was rejected as invalid. Nothing was changed.',
      });
      return;
    }
    if (error instanceof ApiClientError) {
      setFeedback({ tone: 'error', message: error.message });
      return;
    }
    setFeedback({ tone: 'error', message: fallback });
  };

  const handleConfirm = async () => {
    if (!activeOrder || isBusy || activeOrder.status !== 'pending') return;
    setPendingAction('confirm');
    setFeedback(null);
    try {
      const result = await confirmOrderPayment(activeOrder.id);
      const productNote = result.product
        ? ` ${result.product.sku} stock is now ${result.product.qty}.`
        : '';
      setFeedback({
        tone: 'success',
        message: result.changed
          ? `Payment confirmed. Order marked paid.${productNote}`
          : 'Order was already marked paid. Stock was not deducted again.',
      });
    } catch (error) {
      await handleOrderError(error, 'Could not confirm the order payment.');
    } finally {
      setPendingAction(null);
    }
  };

  const handleDispatch = async () => {
    if (!activeOrder || isBusy || activeOrder.status === 'dispatched') return;
    setPendingAction('dispatch');
    setFeedback(null);
    try {
      const result = await dispatchOrder(activeOrder.id);
      const productNote = result.product
        ? ` ${result.product.sku} stock is now ${result.product.qty}.`
        : '';
      setFeedback({
        tone: 'success',
        message: result.changed
          ? `Order marked dispatched.${productNote}`
          : 'Order was already dispatched. No changes were made.',
      });
    } catch (error) {
      await handleOrderError(error, 'Could not mark the order dispatched.');
    } finally {
      setPendingAction(null);
    }
  };

  const confirmDisabled = activeOrder?.status !== 'pending' || isBusy;
  const dispatchDisabled = activeOrder?.status === 'dispatched' || isBusy;

  return (
    <div className="flex-1 flex flex-col min-w-0">
      {/* Top Header */}
      <header className="sticky top-0 z-20 border-b border-dark-outline-variant bg-dark-surface-container-low px-gutter-xl py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-col">
          <h1 className="font-headline text-headline-md text-dark-on-surface">
            Orders &amp; Payment Confirmation
          </h1>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            Review ABA/KHQR transfer details from chat, confirm delivery addresses, and deduct
            PostgreSQL stock_qty.
          </p>
        </div>

        <span className="px-gutter-sm py-gutter-xs rounded-full bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface-variant font-label text-label-sm whitespace-nowrap">
          Manual verification · OCR not wired
        </span>
      </header>

      <main id="orders" className="p-gutter-xl flex flex-col gap-gutter-xl">
        {/* Summary Strip */}
        <section aria-label="Orders summary" className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
          <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-dark-on-surface-variant">
              Total Orders Today
            </span>
            <span className="font-headline text-headline-md text-dark-on-surface tabular-nums">
              {totalCount}
            </span>
          </div>
          <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-dark-on-surface-variant">
              Pending Slip Verify
            </span>
            <span className="font-headline text-headline-md text-warning tabular-nums">
              {pendingCount}
            </span>
          </div>
          <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-dark-on-surface-variant">
              Paid &amp; Stock Deducted
            </span>
            <span className="font-headline text-headline-md text-success tabular-nums">
              {paidCount}
            </span>
          </div>
          <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-dark-on-surface-variant">
              Confirmed Revenue (USD)
            </span>
            <span className="font-headline text-headline-md text-dark-primary tabular-nums">
              ${revenue.toFixed(2)}
            </span>
          </div>
        </section>

        {/* Search & Status Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search order ID, customer, or SKU"
              placeholder="Search order ID, customer, or SKU..."
              className="w-full sm:w-72 px-gutter-md py-gutter-xs rounded bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface placeholder:text-dark-on-surface-variant font-body text-body-md focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary"
            />
            <div className="inline-flex items-center p-1 rounded bg-dark-surface-container border border-dark-outline-variant gap-gutter-xs">
              {filterTabs.map((tab) => {
                const active = filter === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    onClick={() => setFilter(tab.value)}
                    className={`px-gutter-sm py-gutter-xs rounded-sm font-label text-label-sm transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-dark-primary-container text-dark-on-primary-container'
                        : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
          <span className="font-mono text-mono-sm text-dark-on-surface-variant">
            Click any row to inspect payment slip
          </span>
        </div>

        {/* Split Workspace */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-start">
          {/* Orders Table */}
          <div className="xl:col-span-7 rounded-md bg-dark-surface-container border border-dark-outline-variant overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-dark-outline-variant bg-dark-surface-container-low">
                  <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                    Order
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                    Customer
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                    Item &amp; Qty
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                    Total
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-dark-outline-variant">
                {filtered.map((order) => {
                  const badge = statusBadgeProps(order.status);
                  const isSelected = order.id === activeOrder?.id;
                  return (
                    <tr
                      key={order.id}
                      onClick={() => {
                        setSelectedId(order.id);
                        setFeedback(null);
                      }}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-dark-surface-container-high'
                          : 'hover:bg-dark-surface-container-low'
                      }`}
                    >
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-info whitespace-nowrap">
                        {order.id}
                      </td>
                      <td className="px-gutter-md py-gutter-sm whitespace-nowrap">
                        <div className="flex flex-col">
                          <span className="font-label text-label-md text-dark-on-surface">
                            {order.customer}
                          </span>
                          <span className="font-body text-body-sm text-dark-on-surface-variant">
                            {order.channel}
                          </span>
                        </div>
                      </td>
                      <td className="px-gutter-md py-gutter-sm whitespace-nowrap">
                        <div className="flex flex-col">
                          <span className="font-mono text-mono-sm text-dark-on-surface">
                            {order.sku} × {order.qty}
                          </span>
                          <span className="font-body text-body-sm text-dark-on-surface-variant">
                            {order.deliveryLabel}
                          </span>
                        </div>
                      </td>
                      <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-dark-on-surface tabular-nums whitespace-nowrap">
                        ${order.total.toFixed(2)}
                      </td>
                      <td className="px-gutter-md py-gutter-sm whitespace-nowrap">
                        <span
                          className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-dark-on-surface-variant"
                    >
                      {state.orders.length === 0
                        ? 'No orders yet. Seed the database to load the demo orders.'
                        : 'No orders match your filter.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Right Inspector */}
          {activeOrder && (
            <section
              aria-label="Order verification inspector"
              className="xl:col-span-5 rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md"
            >
              <div className="flex items-center justify-between gap-gutter-sm border-b border-dark-outline-variant pb-gutter-sm">
                <div className="flex flex-col">
                  <span className="font-headline text-title-md text-dark-on-surface">
                    {activeOrder.id}
                  </span>
                  <span className="font-body text-body-sm text-dark-on-surface-variant">
                    {activeOrder.customer} · {activeOrder.channel}
                  </span>
                </div>
                <span
                  className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm whitespace-nowrap ${
                    statusBadgeProps(activeOrder.status).className
                  }`}
                >
                  {statusBadgeProps(activeOrder.status).label}
                </span>
              </div>

              <div className="rounded bg-dark-surface-container-low border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-dark-on-surface-variant">
                  Delivery Address &amp; Contact
                </span>
                <span className="font-body text-body-md text-dark-on-surface">
                  {activeOrder.address}
                </span>
                <span className="font-mono text-mono-sm text-info">{activeOrder.phone}</span>
              </div>

              <div className="rounded bg-dark-surface-container-low border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-dark-on-surface-variant">
                    Payment slip fields (OCR not wired)
                  </span>
                  <span className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                    Stored score {activeOrder.ocrConfidence.toFixed(2)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-gutter-sm">
                  <div className="flex flex-col">
                    <span className="font-label text-label-sm text-dark-on-surface-variant">
                      Bank
                    </span>
                    <span className="font-body text-body-md text-dark-on-surface">
                      {activeOrder.bank}
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="font-label text-label-sm text-dark-on-surface-variant">
                      Reference
                    </span>
                    <span className="font-mono text-mono-sm text-dark-on-surface">
                      {activeOrder.reference}
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="font-label text-label-sm text-dark-on-surface-variant">
                      Detected Amount
                    </span>
                    <span className="font-mono text-title-md text-dark-primary tabular-nums">
                      ${activeOrder.total.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="font-label text-label-sm text-dark-on-surface-variant">
                      Matched SKU
                    </span>
                    <span className="font-mono text-mono-sm text-info">
                      {activeOrder.sku} × {activeOrder.qty}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded bg-dark-surface-container-low border border-dark-outline-variant p-gutter-md flex items-center justify-between gap-gutter-sm">
                <div className="flex flex-col">
                  <span className="font-label text-label-sm text-dark-on-surface-variant">
                    PostgreSQL stock_qty sync
                  </span>
                  <span className="font-body text-body-sm text-dark-on-surface">
                    {activeOrder.status === 'pending'
                      ? `Confirming or dispatching deducts up to ${activeOrder.qty} unit(s) (${stockBefore} -> ${stockAfter}).`
                      : `Stock deducted for ${activeOrder.qty} unit(s) (${stockBefore} -> ${stockAfter}).`}
                  </span>
                </div>
                <span className="px-gutter-sm py-0.5 rounded-full bg-dark-surface-container-high border border-dark-outline-variant font-mono text-mono-sm text-dark-on-surface tabular-nums whitespace-nowrap">
                  {stockBefore} -&gt; {stockAfter}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-gutter-sm pt-gutter-xs">
                <button
                  type="button"
                  onClick={() => void handleConfirm()}
                  disabled={confirmDisabled}
                  className="flex-1 inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <CheckCircle2 className="w-[18px] h-[18px]" />
                  <span>{pendingAction === 'confirm' ? 'Confirming…' : 'Confirm & Deduct Stock'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDispatch()}
                  disabled={dispatchDisabled}
                  className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface font-label text-label-md hover:bg-dark-surface-container-highest transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Truck className="w-[18px] h-[18px]" />
                  <span>{pendingAction === 'dispatch' ? 'Dispatching…' : 'Mark Dispatched'}</span>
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
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
