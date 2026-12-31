import { useState } from 'react';
import {
  ArrowRight,
  Bot,
  Check,
  Database,
  Headphones,
  Languages,
  LayoutDashboard,
  MessageCircle,
  Mic,
  Network,
  Package,
  ScanLine,
} from 'lucide-react';
import { PageId, PublicPageId } from '../../types';
import { useShopBot } from '../../context/ShopBotContext';
import { ProductThumb } from '../ProductThumb';

interface FeaturesPageProps {
  onNavigate: (page: PageId) => void;
  onSelectSitePage: (page: PublicPageId) => void;
}

export function FeaturesPage({ onNavigate, onSelectSitePage }: FeaturesPageProps) {
  const { state } = useShopBot();
  const [replyLang, setReplyLang] = useState<'km' | 'en'>('km');
  const threshold = state.settings.confidenceThreshold.toFixed(2);
  const mxProduct = state.products.find((p) => p.sku === 'MX-MASTER-3') ?? state.products[0];

  const capabilities = [
    {
      icon: Network,
      tone: 'text-info',
      code: 'message.in',
      title: 'Unified Messenger, Instagram & Telegram Inbox',
      description:
        'Receives webhooks from all three platforms, normalizes thread IDs and media attachments, and deduplicates message IDs so customers never receive double replies.',
      highlights: [
        'Single queue across Messenger, IG DM, and Telegram',
        'Idempotent messageId deduplication',
        'Manual owner override reply bar on any thread',
      ],
    },
    {
      icon: Mic,
      tone: 'text-warning',
      code: 'voice.decode · photo.scan',
      title: 'Khmer & English Voice Notes + Photo Search',
      description:
        'Transcribes bilingual voice messages with faster-whisper and identifies exact hardware SKUs from customer photos using visual embeddings.',
      highlights: [
        'Supports natural Khmer & English mixed phrasing',
        'Local nickname and synonym score boosting',
        'Inline audio transcript playback in the inbox',
      ],
    },
    {
      icon: Package,
      tone: 'text-dark-primary',
      code: 'shop.match',
      title: 'Live PostgreSQL Stock & Pricing Lookup',
      description:
        'Queries your Drizzle-managed PostgreSQL catalog by SKU, product name, or specs to return accurate unit counts, USD pricing, and delivery rules.',
      highlights: [
        'Instant stock count & price accuracy',
        'Automatic low-stock alerts (1–2 units)',
        'Out-of-stock auto-routing to owner',
      ],
    },
    {
      icon: Headphones,
      tone: 'text-warning',
      code: 'ask.owner',
      title: 'Human-in-the-Loop Telegram Escalation',
      description: `When match confidence drops below ${threshold} or stock hits zero, Shop Bot notifies you on Telegram with inline Approve & Send, Edit Reply, or Out of Stock buttons.`,
      highlights: [
        'One-tap approval synced with Admin Console',
        'Override stock_qty right from the ticket',
        'Edit bilingual draft before sending',
      ],
    },
    {
      icon: ScanLine,
      tone: 'text-info',
      code: 'slip.ocr',
      title: 'ABA & KHQR Payment Slip Verification',
      description:
        'Extracts bank name, reference ID, and transfer amount from payment screenshots sent in chat, then auto-deducts PostgreSQL stock_qty upon confirmation.',
      highlights: [
        'Reads ABA Bank and ACLEDA KHQR slips',
        'Shows OCR confidence and delivery address',
        'One-click Confirm & Deduct Stock workflow',
      ],
    },
    {
      icon: Languages,
      tone: 'text-success',
      code: 'reply.write',
      title: 'Bilingual Reply Templates & Delivery Rules',
      description:
        'Customize Khmer and English templates for In-Stock, Out of Stock, and Payment Confirmation messages with automatic fee calculation.',
      highlights: [
        `Phnom Penh $${state.deliveryFees.phnomPenh.toFixed(2)} · Province $${state.deliveryFees.province.toFixed(2)}`,
        `Free delivery over $${state.deliveryFees.freeOver.toFixed(0)}`,
        'Live template variable preview before saving',
      ],
    },
  ];

  const comparisonRows = [
    {
      capability: 'Khmer & English Voice Note Transcription',
      shopBot: 'Built-in (faster-whisper)',
      generic: 'Text only',
    },
    {
      capability: 'Product Photo & Payment Slip Matching',
      shopBot: 'photo.scan + KHQR OCR',
      generic: 'Not supported',
    },
    {
      capability: 'Live Inventory Check Before Replying',
      shopBot: 'Real-time PostgreSQL query',
      generic: 'Static FAQ answers',
    },
    {
      capability: 'Low-Confidence Safety Handling',
      shopBot: `Escalates below ${threshold} to Telegram`,
      generic: 'Guesses or hallucinates',
    },
    {
      capability: 'Duplicate Webhook Protection',
      shopBot: 'messageId deduplication',
      generic: 'Often sends double replies',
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
            <span className="text-dark-primary">Features</span>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-lg">
            <div className="flex flex-col gap-gutter-sm max-w-2xl">
              <h1 className="font-headline text-display-md text-dark-on-surface text-balance">
                Every tool your shop needs to answer faster without overselling.
              </h1>
              <p className="font-body text-body-md text-dark-on-surface-variant text-pretty">
                Shop Bot pairs bilingual AI understanding with strict live inventory checks and a
                safe owner approval loop—built specifically for Messenger, Instagram, and Telegram
                retail teams.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
              <button
                type="button"
                onClick={() => onSelectSitePage('how-it-works')}
                className="px-gutter-lg py-gutter-sm rounded bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface font-label text-label-md hover:bg-dark-surface-container-highest transition-colors whitespace-nowrap cursor-pointer"
              >
                How It Works
              </button>
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer"
              >
                <LayoutDashboard className="w-4 h-4" />
                <span>Open Dashboard</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities Grid */}
      <section className="px-gutter-xl py-section border-b border-dark-outline-variant bg-dark-surface-container-low">
        <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg">
          {capabilities.map((cap) => {
            const Icon = cap.icon;
            return (
              <article
                key={cap.code}
                className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="w-9 h-9 rounded bg-dark-surface-container-high border border-dark-outline-variant flex items-center justify-center shrink-0">
                    <Icon className={`w-[18px] h-[18px] ${cap.tone}`} />
                  </span>
                  <span className="font-mono text-mono-sm text-dark-on-surface-variant">
                    {cap.code}
                  </span>
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <h2 className="font-headline text-title-md text-dark-on-surface">{cap.title}</h2>
                  <p className="font-body text-body-sm text-dark-on-surface-variant">
                    {cap.description}
                  </p>
                </div>
                <ul className="flex flex-col gap-1.5 pt-gutter-sm border-t border-dark-outline-variant">
                  {cap.highlights.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 font-body text-body-sm text-dark-on-surface"
                    >
                      <Check className="w-3.5 h-3.5 text-success shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      </section>

      {/* Live Bilingual Reply Preview */}
      <section className="px-gutter-xl py-section border-b border-dark-outline-variant">
        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <div className="lg:col-span-5 flex flex-col gap-gutter-md">
            <span className="font-mono text-mono-sm text-info">reply.write preview</span>
            <h2 className="font-headline text-headline-md text-dark-on-surface text-balance">
              Natural replies in Khmer and English—grounded in live catalog data.
            </h2>
            <p className="font-body text-body-md text-dark-on-surface-variant">
              Switch languages below to preview how Shop Bot dynamically injects stock quantities,
              USD pricing, and delivery notes straight from your catalog.
            </p>
            <div className="inline-flex items-center p-1 rounded bg-dark-surface-container border border-dark-outline-variant gap-gutter-xs self-start">
              <button
                type="button"
                onClick={() => setReplyLang('km')}
                className={`px-gutter-md py-gutter-xs rounded-sm font-label text-label-sm transition-colors cursor-pointer whitespace-nowrap ${
                  replyLang === 'km'
                    ? 'bg-dark-primary-container text-dark-on-primary-container'
                    : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                }`}
              >
                Khmer Reply
              </button>
              <button
                type="button"
                onClick={() => setReplyLang('en')}
                className={`px-gutter-md py-gutter-xs rounded-sm font-label text-label-sm transition-colors cursor-pointer whitespace-nowrap ${
                  replyLang === 'en'
                    ? 'bg-dark-primary-container text-dark-on-primary-container'
                    : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                }`}
              >
                English Reply
              </button>
            </div>
            <div>
              <button
                type="button"
                onClick={() => onNavigate('templates')}
                className="inline-flex items-center gap-1.5 font-label text-label-md text-dark-primary hover:underline cursor-pointer"
              >
                <span>Edit reply templates in Console</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-md bg-dark-surface-container-low border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between pb-gutter-sm border-b border-dark-outline-variant">
              <div className="flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-info" />
                <span className="font-label text-label-md text-dark-on-surface">
                  Customer Thread · {replyLang === 'km' ? 'Khmer Mode' : 'English Mode'}
                </span>
              </div>
              <span className="font-mono text-mono-sm text-success tabular-nums">
                95% match · auto-sent
              </span>
            </div>

            <div className="rounded bg-dark-surface-container-high border border-dark-outline-variant p-gutter-md flex flex-col gap-1">
              <span className="font-label text-label-sm text-dark-on-surface-variant">
                Customer · Messenger
              </span>
              <p className="khmer-text text-body-md text-dark-on-surface">
                {replyLang === 'km'
                  ? 'បង MX Master 3 មានអត់បង? តម្លៃប៉ុន្មានដែរ?'
                  : 'Hi! Do you still have the Logitech MX Master 3 in stock and how much is it?'}
              </p>
            </div>

            <div className="rounded-sm bg-dark-surface-container border border-dark-primary px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm">
              <span className="inline-flex items-center gap-2 font-mono text-mono-sm text-dark-on-surface">
                <Database className="w-4 h-4 text-dark-primary" />
                <span>shop.match: {mxProduct?.sku ?? 'MX-MASTER-3'}</span>
              </span>
              <span className="font-mono text-mono-sm text-success tabular-nums whitespace-nowrap">
                {mxProduct?.qty ?? 4} in stock · ${(mxProduct?.price ?? 109).toFixed(2)}
              </span>
            </div>

            <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
              <div className="flex items-center gap-1.5 text-info">
                <Bot className="w-4 h-4" />
                <span className="font-label text-label-sm">Shop Bot · Auto-Reply</span>
              </div>
              <p className="khmer-text text-body-md text-dark-on-surface">
                {replyLang === 'km'
                  ? `សួស្តីបង! ${mxProduct?.name ?? 'Logitech MX Master 3'} មានក្នុងស្តុក (${mxProduct?.qty ?? 4} គ្រឿង) តម្លៃ $${(mxProduct?.price ?? 109).toFixed(2)} ដឹកជញ្ជូនភ្នំពេញឥតគិតថ្លៃ។`
                  : `Hi! ${mxProduct?.name ?? 'Logitech MX Master 3'} is in stock (${mxProduct?.qty ?? 4} available) at $${(mxProduct?.price ?? 109).toFixed(2)} with free same-day Phnom Penh delivery.`}
              </p>
              <div className="flex items-center gap-gutter-md pt-gutter-xs">
                <ProductThumb
                  src={mxProduct?.image}
                  alt={mxProduct?.name ?? 'Logitech MX Master 3'}
                  className="w-16 h-12"
                />
                <div className="flex flex-col">
                  <span className="font-label text-label-md text-dark-on-surface">
                    {mxProduct?.name ?? 'Logitech MX Master 3'}
                  </span>
                  <span className="font-mono text-label-sm text-success">
                    {mxProduct?.deliveryNote ?? 'Same-day Phnom Penh (Free)'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Comparison Table */}
      <section className="px-gutter-xl py-section bg-dark-surface-container-low">
        <div className="max-w-6xl mx-auto flex flex-col gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-md text-dark-on-surface">
              Why retail teams switch to Shop Bot
            </h2>
            <p className="font-body text-body-md text-dark-on-surface-variant">
              Side-by-side comparison against generic FAQ chatbots.
            </p>
          </div>

          <div className="rounded-md bg-dark-surface-container border border-dark-outline-variant overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-dark-outline-variant bg-dark-surface-container-low">
                  <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                    Capability
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-primary">
                    Shop Bot
                  </th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">
                    Generic Chatbot
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-dark-outline-variant">
                {comparisonRows.map((row) => (
                  <tr key={row.capability}>
                    <td className="px-gutter-md py-gutter-sm font-label text-label-md text-dark-on-surface">
                      {row.capability}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-success">
                      {row.shopBot}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-body text-body-sm text-dark-on-surface-variant">
                      {row.generic}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
