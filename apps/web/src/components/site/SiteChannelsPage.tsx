import { useState } from 'react';
import {
  ArrowRight,
  Bot,
  Camera,
  Check,
  LayoutDashboard,
  MessageCircle,
  Send,
} from 'lucide-react';
import { Channel, PageId, PublicPageId } from '../../types';
import { useShopBot } from '../../context/ShopBotContext';
import { ProductThumb } from '../ProductThumb';

interface SiteChannelsPageProps {
  onNavigate: (page: PageId) => void;
  onSelectSitePage: (page: PublicPageId) => void;
}

export function SiteChannelsPage({ onNavigate, onSelectSitePage }: SiteChannelsPageProps) {
  const { state } = useShopBot();
  const [selectedChannel, setSelectedChannel] = useState<Channel>('Messenger');

  const mxProduct = state.products.find((p) => p.sku === 'MX-MASTER-3');
  const edifierProduct = state.products.find((p) => p.sku === 'EDIFIER-S880');
  const sonyProduct = state.products.find((p) => p.sku === 'SONY-XM5-SLV');

  const channelMeta: Record<
    Channel,
    {
      icon: typeof MessageCircle;
      accent: string;
      borderActive: string;
      supportedInputs: string[];
      capabilities: string[];
      sampleCustomer: string;
      sampleMessage: string;
      sampleReply: string;
      sampleNote: string;
      sampleProduct?: typeof mxProduct;
    }
  > = {
    Messenger: {
      icon: MessageCircle,
      accent: 'text-info',
      borderActive: 'border-info',
      supportedInputs: ['Text', 'Khmer/EN Voice Notes', 'Product Photos', 'ABA/KHQR Slips'],
      capabilities: [
        'Normalizes Facebook Page webhooks to unified message.in events',
        'Deduplicates retried Meta deliveries using messageId',
        'Sends product card photo + bilingual price & stock reply',
      ],
      sampleCustomer: 'Sreypov',
      sampleMessage: 'បង MX Master 3 មានអត់បង? តម្លៃប៉ុន្មានដែរ?',
      sampleReply:
        'សួស្តីបង! Logitech MX Master 3 មានក្នុងស្តុក 4 គ្រឿង តម្លៃ $109.00 ដឹកជញ្ជូនភ្នំពេញឥតគិតថ្លៃ។',
      sampleNote: 'voice.decode 0:12 · 95% confidence',
      sampleProduct: mxProduct,
    },
    Instagram: {
      icon: Camera,
      accent: 'text-dark-tertiary',
      borderActive: 'border-dark-tertiary',
      supportedInputs: ['DM Text', 'Story Replies', 'Voice Notes', 'Screenshot Attachments'],
      capabilities: [
        'Captures Story replies and image DMs straight into Live Inbox',
        'Matches customer screenshots to PostgreSQL SKUs via photo.scan',
        'Flags low-stock items before confirming reservations',
      ],
      sampleCustomer: 'Rithy',
      sampleMessage: 'Can you ship this Edifier S880DB pair to Siem Reap tomorrow?',
      sampleReply:
        'Yes! Edifier S880DB is in stock (3 units) at $249.00 with next-day shipping to Siem Reap.',
      sampleNote: 'photo.scan + voice · 89% confidence',
      sampleProduct: edifierProduct,
    },
    Telegram: {
      icon: Send,
      accent: 'text-info',
      borderActive: 'border-info',
      supportedInputs: ['Customer Chat', 'Voice Messages', 'KHQR Receipts', 'Owner Callbacks'],
      capabilities: [
        'Handles both customer DMs and private shop owner approval bot',
        `Sends inline Approve & Send / Edit / Out of Stock buttons to ${state.settings.ownerTelegramId}`,
        'Syncs owner actions immediately back to the Admin Console queue',
      ],
      sampleCustomer: 'Lina',
      sampleMessage: 'Do you still have Sony WH-1000XM5 Silver for tonight delivery?',
      sampleReply:
        'Last unit detected (1 left) — escalated to owner Telegram chat for one-tap confirmation.',
      sampleNote: 'ask.owner callback · 72% confidence',
      sampleProduct: sonyProduct,
    },
  };

  const active = channelMeta[selectedChannel];
  const activeConfig = state.settings.channels[selectedChannel];
  const ActiveIcon = active.icon;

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
            <span className="text-dark-primary">Channels</span>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-lg">
            <div className="flex flex-col gap-gutter-sm max-w-2xl">
              <h1 className="font-headline text-display-md text-dark-on-surface text-balance">
                Three customer channels, one reliable inbox.
              </h1>
              <p className="font-body text-body-md text-dark-on-surface-variant text-pretty">
                Shop Bot connects Messenger, Instagram DM, and Telegram into a single normalized
                pipeline so every buyer gets fast, accurate answers on the app they already use.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('channels')}
              className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>Configure Webhooks</span>
            </button>
          </div>
        </div>
      </section>

      {/* Channel Cards Selector */}
      <section className="px-gutter-xl py-section border-b border-dark-outline-variant bg-dark-surface-container-low">
        <div className="max-w-6xl mx-auto flex flex-col gap-gutter-xl">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
            {(['Messenger', 'Instagram', 'Telegram'] as Channel[]).map((chKey) => {
              const ch = state.settings.channels[chKey];
              const meta = channelMeta[chKey];
              const Icon = meta.icon;
              const isSelected = selectedChannel === chKey;
              return (
                <button
                  key={chKey}
                  type="button"
                  onClick={() => setSelectedChannel(chKey)}
                  className={`text-left rounded-md bg-dark-surface-container border p-gutter-lg flex flex-col gap-gutter-sm transition-colors duration-150 cursor-pointer ${
                    isSelected
                      ? `${meta.borderActive} bg-dark-surface-container-high`
                      : 'border-dark-outline-variant hover:border-dark-primary'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-gutter-sm font-headline text-title-md text-dark-on-surface">
                      <Icon className={`w-5 h-5 ${meta.accent}`} />
                      <span>{ch.name}</span>
                    </span>
                    <span
                      className={`px-gutter-sm py-0.5 rounded-full font-label text-label-sm whitespace-nowrap ${
                        ch.enabled
                          ? 'bg-success-container text-on-success-container'
                          : 'bg-dark-surface-container text-dark-on-surface-variant'
                      }`}
                    >
                      {ch.enabled ? 'Enabled' : 'Paused'}
                    </span>
                  </div>
                  <span className="font-mono text-mono-sm text-dark-on-surface-variant">
                    {ch.webhook}
                  </span>
                  <p className="font-body text-body-sm text-dark-on-surface-variant">
                    {ch.description}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Active Channel Deep-Dive */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
            <div className="lg:col-span-6 rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between gap-2 pb-gutter-sm border-b border-dark-outline-variant">
                <div className="flex items-center gap-gutter-sm">
                  <ActiveIcon className={`w-5 h-5 ${active.accent}`} />
                  <h2 className="font-headline text-headline-md text-dark-on-surface">
                    {activeConfig.name} Integration
                  </h2>
                </div>
                <span className="font-mono text-mono-sm text-info">{activeConfig.webhook}</span>
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-dark-on-surface-variant">
                  Supported Inputs
                </span>
                <p className="font-body text-body-sm text-dark-on-surface">
                  {active.supportedInputs.join(' · ')}
                </p>
              </div>

              <ul className="flex flex-col gap-2 pt-gutter-xs border-t border-dark-outline-variant">
                {active.capabilities.map((cap) => (
                  <li
                    key={cap}
                    className="flex items-start gap-2 font-body text-body-sm text-dark-on-surface"
                  >
                    <Check className="w-4 h-4 text-success shrink-0 mt-0.5" />
                    <span>{cap}</span>
                  </li>
                ))}
              </ul>

              <div className="pt-gutter-sm flex flex-wrap gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => onNavigate('inbox')}
                  className="inline-flex items-center gap-1.5 font-label text-label-md text-dark-primary hover:underline cursor-pointer"
                >
                  <span>View {selectedChannel} threads in Live Inbox</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Channel Thread Preview */}
            <div className="lg:col-span-6 rounded-md bg-dark-surface-container-low border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between gap-2 pb-gutter-sm border-b border-dark-outline-variant">
                <span className="font-label text-label-md text-dark-on-surface">
                  Sample {selectedChannel} Exchange
                </span>
                <span className="font-mono text-mono-sm text-dark-on-surface-variant">
                  {active.sampleNote}
                </span>
              </div>

              <div className="rounded bg-dark-surface-container-high border border-dark-outline-variant p-gutter-md flex flex-col gap-1">
                <span className="font-label text-label-sm text-dark-on-surface-variant">
                  Customer · {active.sampleCustomer}
                </span>
                <p className="khmer-text text-body-md text-dark-on-surface">
                  {active.sampleMessage}
                </p>
              </div>

              <div
                className={`rounded bg-dark-surface-container border p-gutter-md flex flex-col gap-gutter-sm ${
                  selectedChannel === 'Telegram' ? 'border-warning' : 'border-dark-primary'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <Bot
                    className={`w-4 h-4 ${
                      selectedChannel === 'Telegram' ? 'text-warning' : 'text-info'
                    }`}
                  />
                  <span
                    className={`font-label text-label-sm ${
                      selectedChannel === 'Telegram' ? 'text-warning' : 'text-info'
                    }`}
                  >
                    {selectedChannel === 'Telegram' ? 'Owner Escalation Triggered' : 'Shop Bot Auto-Reply'}
                  </span>
                </div>
                <p className="khmer-text text-body-md text-dark-on-surface">
                  {active.sampleReply}
                </p>
                {active.sampleProduct && (
                  <div className="flex items-center gap-gutter-md pt-gutter-xs">
                    <ProductThumb
                      src={active.sampleProduct.image}
                      alt={active.sampleProduct.name}
                      className="w-16 h-12"
                    />
                    <div className="flex flex-col">
                      <span className="font-label text-label-md text-dark-on-surface">
                        {active.sampleProduct.name}
                      </span>
                      <span className="font-mono text-label-sm text-success tabular-nums">
                        {active.sampleProduct.qty} in stock · ${active.sampleProduct.price.toFixed(2)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
