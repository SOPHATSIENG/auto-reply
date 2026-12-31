import { useState } from 'react';
import {
  ArrowRight,
  Database,
  Headphones,
  LayoutDashboard,
  MessageSquare,
  Mic,
  Send,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { PageId, PublicPageId } from '../../types';
import {
  interpolateTemplate,
  matchMessageToProduct,
  useShopBot,
} from '../../context/ShopBotContext';

interface SiteWorkflowPageProps {
  onNavigate: (page: PageId) => void;
  onSelectSitePage: (page: PublicPageId) => void;
}

const SAMPLE_PROMPTS = [
  { label: 'Khmer Mouse Query', text: 'បង មានម៉ៅឥតខ្សែ MX Master 3 អត់?' },
  { label: 'Keychron K2 Pro', text: 'Keychron K2 wireless mechanical keyboard?' },
  { label: 'Out-of-Stock Tray', text: 'Under desk cable tray in stock?' },
  { label: 'Uncertain Bundle', text: 'Do you offer a discount for 2 desks?' },
];

export function SiteWorkflowPage({ onNavigate, onSelectSitePage }: SiteWorkflowPageProps) {
  const { state } = useShopBot();
  const [message, setMessage] = useState(SAMPLE_PROMPTS[0].text);
  const [gate, setGate] = useState(state.settings.confidenceThreshold);

  const match = matchMessageToProduct(message, state.products, state.synonyms);
  const hasProduct = Boolean(match.product);
  const stockQty = match.product?.qty ?? 0;
  const autoPass = hasProduct && stockQty > 1 && match.confidence >= gate;
  const isKhmer = /[\u1780-\u17FF]/.test(message);

  const previewReply = match.product
    ? autoPass
      ? interpolateTemplate(
          isKhmer ? state.templates.instock.kh : state.templates.instock.en,
          match.product,
          state.deliveryFees.phnomPenh
        )
      : stockQty === 0
        ? interpolateTemplate(
            isKhmer ? state.templates.oos.kh : state.templates.oos.en,
            match.product,
            state.deliveryFees.phnomPenh
          )
        : `Holding reply for owner approval because stock is low (${stockQty} left) or confidence (${match.confidence.toFixed(2)}) is below ${gate.toFixed(2)}.`
    : 'No confident SKU match found — routed to Telegram owner approval queue for human reply.';

  const steps = [
    {
      step: '01',
      code: 'message.in',
      title: 'Webhook Ingest',
      desc: 'Unifies Messenger, Instagram DM, and Telegram events and deduplicates messageId.',
      icon: MessageSquare,
      tone: 'text-info',
      active: true,
    },
    {
      step: '02',
      code: 'voice.decode',
      title: 'AI Understanding',
      desc: 'Transcribes Khmer/English voice notes and scans attached product or slip photos.',
      icon: Mic,
      tone: 'text-warning',
      active: message.trim().length > 0,
    },
    {
      step: '03',
      code: 'shop.match',
      title: 'Catalog Lookup',
      desc: match.product
        ? `Matched ${match.product.sku} (${stockQty} units · $${match.product.price.toFixed(0)})`
        : 'Scanning catalog SKUs & local nicknames…',
      icon: Database,
      tone: 'text-dark-primary',
      active: hasProduct,
    },
    {
      step: '04',
      code: 'check.sure',
      title: 'Confidence Gate',
      desc: `Score ${match.confidence.toFixed(2)} compared against ${gate.toFixed(2)} gate & stock > 1.`,
      icon: ShieldCheck,
      tone: autoPass ? 'text-success' : 'text-warning',
      active: true,
    },
    {
      step: '05',
      code: 'ask.owner',
      title: 'Owner Approval',
      desc: `Sends inline Telegram card to ${state.settings.ownerTelegramId} if uncertain or low stock.`,
      icon: Headphones,
      tone: 'text-warning',
      active: !autoPass,
    },
    {
      step: '06',
      code: 'reply.write',
      title: 'Auto-Reply Dispatch',
      desc: 'Formats bilingual answer with delivery fees and sends straight to the customer.',
      icon: Send,
      tone: 'text-success',
      active: autoPass,
    },
  ];

  return (
    <div className="flex-1">
      {/* Page Hero */}
      <section className="px-gutter-xl py-section border-b border-dark-outline-variant">
        <div className="max-w-6xl mx-auto flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-xs text-label-sm font-mono text-dark-on-surface-variant">
            <button
              type="button"
              onClick={() => onSelectSitePage('home')}
              className="hover:text-dark-on-surface cursor-pointer"
            >
              Shop Bot
            </button>
            <span aria-hidden="true">/</span>
            <span className="text-dark-primary">Workflow</span>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-lg">
            <div className="flex flex-col gap-gutter-sm max-w-2xl">
              <h1 className="font-headline text-display-md text-dark-on-surface text-balance">
                The 6-step pipeline that keeps every reply accurate.
              </h1>
              <p className="font-body text-body-md text-dark-on-surface-variant text-pretty">
                Test any customer message below and adjust the confidence gate to see exactly how
                Shop Bot routes real chats in real time.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('workflow')}
              className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>Open Workflow Studio</span>
            </button>
          </div>
        </div>
      </section>

      {/* Interactive Routing Simulator */}
      <section className="px-gutter-xl py-section border-b border-dark-outline-variant bg-dark-surface-container-low">
        <div className="max-w-6xl mx-auto flex flex-col gap-gutter-xl">
          <div className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-dark-primary" />
                <h2 className="font-headline text-title-md text-dark-on-surface">
                  Interactive Pipeline Simulator
                </h2>
              </div>
              <div className="flex flex-wrap gap-gutter-xs">
                {SAMPLE_PROMPTS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setMessage(preset.text)}
                    className={`px-gutter-sm py-gutter-xs rounded-sm border font-label text-label-sm transition-colors cursor-pointer whitespace-nowrap ${
                      message === preset.text
                        ? 'bg-dark-primary-container border-dark-primary text-dark-on-primary-container'
                        : 'bg-dark-surface-container-low border-dark-outline-variant text-dark-on-surface-variant hover:text-dark-on-surface'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-end">
              <label className="lg:col-span-8 flex flex-col gap-1">
                <span className="font-label text-label-sm text-dark-on-surface-variant">
                  Customer Message (Khmer or English)
                </span>
                <input
                  type="text"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Type a customer question..."
                  className="khmer-text px-gutter-md py-gutter-sm rounded bg-dark-surface-container-low border border-dark-outline-variant text-dark-on-surface font-body text-body-md focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary"
                />
              </label>

              <div className="lg:col-span-4 flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="site-gate-slider"
                    className="font-label text-label-sm text-dark-on-surface-variant"
                  >
                    Confidence Gate (check.sure)
                  </label>
                  <span className="font-mono text-mono-sm text-success tabular-nums">
                    {gate.toFixed(2)}
                  </span>
                </div>
                <input
                  id="site-gate-slider"
                  type="range"
                  min={0.5}
                  max={0.99}
                  step={0.01}
                  value={gate}
                  onChange={(e) => setGate(Number.parseFloat(e.target.value))}
                  className="w-full accent-dark-primary cursor-pointer"
                />
              </div>
            </div>

            {/* Output Banner */}
            <div
              className={`rounded bg-dark-surface-container-low border p-gutter-md flex flex-col gap-gutter-xs ${
                autoPass ? 'border-success' : 'border-warning'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`font-label text-label-md ${
                    autoPass ? 'text-success' : 'text-warning'
                  }`}
                >
                  {autoPass
                    ? 'Route: Auto-Reply to Customer'
                    : 'Route: Escalate to Owner Approvals (ask.owner)'}
                </span>
                <span className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                  Score {match.confidence.toFixed(2)} ·{' '}
                  {match.product ? `${match.product.sku} (qty: ${stockQty})` : 'Unmatched'}
                </span>
              </div>
              <p className="khmer-text font-body text-body-sm text-dark-on-surface">
                {previewReply}
              </p>
            </div>
          </div>

          {/* 6-Step Visual Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
            {steps.map((s) => {
              const Icon = s.icon;
              return (
                <article
                  key={s.code}
                  className={`rounded-md bg-dark-surface-container border p-gutter-lg flex flex-col gap-gutter-sm transition-opacity ${
                    s.active
                      ? 'border-dark-outline-variant opacity-100'
                      : 'border-dark-outline-variant/60 opacity-55'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-mono text-mono-sm text-dark-on-surface-variant">
                      <Icon className={`w-4 h-4 ${s.tone}`} />
                      <span>Step {s.step}</span>
                    </span>
                    <span className={`font-mono text-mono-sm ${s.tone}`}>{s.code}</span>
                  </div>
                  <h3 className="font-headline text-title-md text-dark-on-surface">{s.title}</h3>
                  <p className="font-body text-body-sm text-dark-on-surface-variant">{s.desc}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* CTA Strip */}
      <section className="px-gutter-xl py-section">
        <div className="max-w-6xl mx-auto rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-title-md text-dark-on-surface">
              Ready to run real webhooks against your catalog?
            </h2>
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              Launch the Operations Dashboard to test live messages, edit replies, and track orders.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="inline-flex items-center gap-2 px-gutter-lg py-gutter-sm rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:opacity-90 transition-opacity shrink-0 whitespace-nowrap cursor-pointer"
          >
            <span>Open Dashboard</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>
    </div>
  );
}
