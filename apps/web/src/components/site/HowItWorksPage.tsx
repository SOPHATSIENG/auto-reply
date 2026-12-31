import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Database,
  Headphones,
  LayoutDashboard,
  MessageSquare,
  Mic,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { PageId, PublicPageId } from '../../types';
import { useShopBot } from '../../context/ShopBotContext';
import { ProductThumb } from '../ProductThumb';

interface HowItWorksPageProps {
  onNavigate: (page: PageId) => void;
  onSelectSitePage: (page: PublicPageId) => void;
}

interface Scenario {
  id: 'instock' | 'lowstock' | 'oos';
  label: string;
  channel: string;
  inputType: string;
  customer: string;
  rawInput: string;
  decoded: string;
  sku: string;
  stockLabel: string;
  score: number;
  outcome: 'auto' | 'owner';
  outcomeTitle: string;
  reply: string;
}

export function HowItWorksPage({ onNavigate, onSelectSitePage }: HowItWorksPageProps) {
  const { state } = useShopBot();
  const threshold = state.settings.confidenceThreshold;
  const mxProduct = state.products.find((p) => p.sku === 'MX-MASTER-3');
  const sonyProduct = state.products.find((p) => p.sku === 'SONY-XM5-SLV');

  const scenarios: Scenario[] = [
    {
      id: 'instock',
      label: 'In-Stock Voice Note',
      channel: 'Messenger',
      inputType: 'Khmer Voice 0:12',
      customer: 'Sreypov',
      rawInput: 'Voice audio attached (0:12 · Khmer)',
      decoded: 'បង MX Master 3 មានអត់បង? តម្លៃប៉ុន្មានដែរ?',
      sku: 'MX-MASTER-3',
      stockLabel: `${mxProduct?.qty ?? 4} in stock · $${(mxProduct?.price ?? 109).toFixed(2)}`,
      score: 0.95,
      outcome: 'auto',
      outcomeTitle: 'Auto-Replied in 1.8s',
      reply:
        'សួស្តីបង! Logitech MX Master 3 Mouse មានក្នុងស្តុកស្រាប់ តម្លៃ $109.00 ធានា 1 ឆ្នាំ និងដឹកជញ្ជូនឥតគិតថ្លៃ។',
    },
    {
      id: 'lowstock',
      label: 'Low-Stock Last Unit',
      channel: 'Telegram',
      inputType: 'English Text',
      customer: 'Lina',
      rawInput: 'Do you still have Sony WH-1000XM5 Silver for tonight delivery?',
      decoded: 'Query: Sony WH-1000XM5 Silver · urgent delivery',
      sku: 'SONY-XM5-SLV',
      stockLabel: `${sonyProduct?.qty ?? 1} left (Low stock) · $${(sonyProduct?.price ?? 329).toFixed(2)}`,
      score: 0.72,
      outcome: 'owner',
      outcomeTitle: 'Escalated to Telegram Owner Queue',
      reply:
        'Draft sent to @shop_owner_kh with inline buttons: Approve & Send, Edit Reply, or Out of Stock.',
    },
    {
      id: 'oos',
      label: 'Out-of-Stock Check',
      channel: 'Instagram',
      inputType: 'Photo + Text',
      customer: 'Bora',
      rawInput: 'Is this under-desk cable tray still available?',
      decoded: 'Visual match: Steel 60cm Cable Tray (Matte Black)',
      sku: 'CABLE-TRAY-BLK',
      stockLabel: '0 units · Restocking Friday',
      score: 0.91,
      outcome: 'owner',
      outcomeTitle: 'Held for Restock Confirmation',
      reply:
        'Stock is zero, so Shop Bot holds the auto-reply and asks the owner to confirm Friday restock ETA.',
    },
  ];

  const [activeScenarioId, setActiveScenarioId] = useState<Scenario['id']>('instock');
  const scenario = scenarios.find((s) => s.id === activeScenarioId) ?? scenarios[0];

  const stages = [
    {
      step: 'Step 1',
      code: 'message.in',
      icon: MessageSquare,
      tone: 'text-info',
      title: 'Receive & Deduplicate',
      detail: `${scenario.customer} via ${scenario.channel} (${scenario.inputType}). Unique messageId prevents duplicate replies.`,
    },
    {
      step: 'Step 2',
      code: 'voice.decode · photo.scan',
      icon: Mic,
      tone: 'text-warning',
      title: 'Understand Message',
      detail: scenario.decoded,
    },
    {
      step: 'Step 3',
      code: 'shop.match',
      icon: Database,
      tone: 'text-dark-primary',
      title: 'Verify Live Stock',
      detail: `${scenario.sku} · ${scenario.stockLabel}`,
    },
    {
      step: 'Step 4',
      code: 'check.sure',
      icon: ShieldCheck,
      tone: scenario.outcome === 'auto' ? 'text-success' : 'text-warning',
      title: 'Confidence Gate',
      detail: `Score ${scenario.score.toFixed(2)} vs gate ${threshold.toFixed(2)} -> ${
        scenario.outcome === 'auto' ? 'Pass to auto-reply' : 'Route to owner'
      }`,
    },
    {
      step: 'Step 5',
      code: scenario.outcome === 'auto' ? 'reply.write -> send' : 'ask.owner',
      icon: scenario.outcome === 'auto' ? Send : Headphones,
      tone: scenario.outcome === 'auto' ? 'text-success' : 'text-warning',
      title: scenario.outcomeTitle,
      detail: scenario.reply,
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
            <span className="text-dark-primary">How It Works</span>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-lg">
            <div className="flex flex-col gap-gutter-sm max-w-2xl">
              <h1 className="font-headline text-display-md text-dark-on-surface text-balance">
                How every customer message goes from chat to accurate reply.
              </h1>
              <p className="font-body text-body-md text-dark-on-surface-variant text-pretty">
                Pick a real retail scenario below to trace how Shop Bot decodes voice or photos,
                checks live inventory, and decides whether to auto-reply or ask you first.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectSitePage('workflow')}
              className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Try Live Workflow Simulator</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Interactive Scenario Trace */}
      <section className="px-gutter-xl py-section border-b border-dark-outline-variant bg-dark-surface-container-low">
        <div className="max-w-6xl mx-auto flex flex-col gap-gutter-xl">
          {/* Scenario Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="inline-flex flex-wrap items-center p-1 rounded bg-dark-surface-container border border-dark-outline-variant gap-gutter-xs">
              {scenarios.map((item) => {
                const active = item.id === scenario.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveScenarioId(item.id)}
                    className={`px-gutter-md py-gutter-xs rounded-sm font-label text-label-sm transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-dark-primary-container text-dark-on-primary-container'
                        : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            <span className="font-mono text-mono-sm text-dark-on-surface-variant">
              Current gate: score &gt;= {threshold.toFixed(2)} &amp; stock &gt; 1
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
            {/* Step-by-step vertical timeline */}
            <div className="lg:col-span-7 flex flex-col gap-gutter-sm">
              {stages.map((st, idx) => {
                const Icon = st.icon;
                const isLast = idx === stages.length - 1;
                return (
                  <article
                    key={st.step}
                    className={`rounded-md bg-dark-surface-container border p-gutter-md flex items-start gap-gutter-md ${
                      isLast
                        ? scenario.outcome === 'auto'
                          ? 'border-success'
                          : 'border-warning'
                        : 'border-dark-outline-variant'
                    }`}
                  >
                    <span className="w-9 h-9 rounded bg-dark-surface-container-high border border-dark-outline-variant flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className={`w-[18px] h-[18px] ${st.tone}`} />
                    </span>
                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-gutter-sm">
                        <span className="font-mono text-mono-sm text-dark-on-surface-variant">
                          {st.step}
                        </span>
                        <span className={`font-mono text-mono-sm ${st.tone}`}>{st.code}</span>
                      </div>
                      <h2 className="font-headline text-title-md text-dark-on-surface">
                        {st.title}
                      </h2>
                      <p className="khmer-text font-body text-body-sm text-dark-on-surface-variant">
                        {st.detail}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Result Summary Card */}
            <aside className="lg:col-span-5 rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between pb-gutter-sm border-b border-dark-outline-variant">
                <span className="font-headline text-title-md text-dark-on-surface">
                  Scenario Outcome
                </span>
                <span
                  className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm whitespace-nowrap ${
                    scenario.outcome === 'auto'
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-warning-container text-on-warning-container'
                  }`}
                >
                  {scenario.outcome === 'auto' ? 'Auto-Replied' : 'Owner Approval'}
                </span>
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-dark-on-surface-variant">
                  Incoming ({scenario.channel} · {scenario.inputType})
                </span>
                <p className="rounded bg-dark-surface-container-low border border-dark-outline-variant p-gutter-sm font-body text-body-sm text-dark-on-surface">
                  {scenario.rawInput}
                </p>
              </div>

              {scenario.id === 'instock' && mxProduct && (
                <div className="flex items-center gap-gutter-md rounded bg-dark-surface-container-low border border-dark-outline-variant p-gutter-sm">
                  <ProductThumb src={mxProduct.image} alt={mxProduct.name} className="w-16 h-12" />
                  <div className="flex flex-col">
                    <span className="font-label text-label-md text-dark-on-surface">
                      {mxProduct.name}
                    </span>
                    <span className="font-mono text-mono-sm text-success tabular-nums">
                      {mxProduct.qty} in stock · ${mxProduct.price.toFixed(2)}
                    </span>
                  </div>
                </div>
              )}

              {scenario.id === 'lowstock' && sonyProduct && (
                <div className="flex items-center gap-gutter-md rounded bg-dark-surface-container-low border border-dark-outline-variant p-gutter-sm">
                  <ProductThumb
                    src={sonyProduct.image}
                    alt={sonyProduct.name}
                    className="w-16 h-12"
                  />
                  <div className="flex flex-col">
                    <span className="font-label text-label-md text-dark-on-surface">
                      {sonyProduct.name}
                    </span>
                    <span className="font-mono text-mono-sm text-warning tabular-nums">
                      {sonyProduct.qty} left · ${sonyProduct.price.toFixed(2)}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-gutter-xs pt-gutter-sm border-t border-dark-outline-variant">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-sm text-dark-on-surface-variant">
                    Confidence Score
                  </span>
                  <span
                    className={`font-mono text-mono-sm tabular-nums ${
                      scenario.score >= threshold ? 'text-success' : 'text-warning'
                    }`}
                  >
                    {scenario.score.toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-sm text-dark-on-surface-variant">
                    Destination
                  </span>
                  <span className="font-mono text-mono-sm text-dark-on-surface">
                    {scenario.outcome === 'auto' ? 'Customer Chat' : 'Owner Approvals Queue'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onNavigate(scenario.outcome === 'auto' ? 'inbox' : 'approvals')}
                className="w-full inline-flex items-center justify-center gap-2 px-gutter-md py-gutter-sm rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-md hover:opacity-90 transition-opacity cursor-pointer"
              >
                <LayoutDashboard className="w-4 h-4" />
                <span>
                  {scenario.outcome === 'auto'
                    ? 'Inspect in Live Inbox'
                    : 'Review in Owner Approvals'}
                </span>
              </button>
            </aside>
          </div>
        </div>
      </section>

      {/* Setup Readiness Strip */}
      <section className="px-gutter-xl py-section">
        <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
          <div className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-xs">
            <CheckCircle2 className="w-5 h-5 text-success" />
            <h3 className="font-headline text-title-md text-dark-on-surface">
              Connect your 3 webhooks
            </h3>
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              Point Messenger, Instagram DM, and Telegram webhooks to the Shop Bot API on port 4141.
            </p>
          </div>
          <div className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-xs">
            <CheckCircle2 className="w-5 h-5 text-success" />
            <h3 className="font-headline text-title-md text-dark-on-surface">
              Sync product SKUs &amp; prices
            </h3>
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              Add items, specs, stock quantities, and local Khmer nicknames in the Catalog view.
            </p>
          </div>
          <div className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-xs">
            <CheckCircle2 className="w-5 h-5 text-success" />
            <h3 className="font-headline text-title-md text-dark-on-surface">
              Link owner Telegram ID
            </h3>
            <p className="font-body text-body-sm text-dark-on-surface-variant">
              Receive inline escalation buttons whenever a question is uncertain or stock runs out.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
