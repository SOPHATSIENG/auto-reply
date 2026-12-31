import { useState } from 'react';
import {
  ArrowRight,
  Bot,
  Database,
  Headphones,
  LayoutDashboard,
  Menu,
  MessageCircle,
  Mic,
  Network,
  Package,
  X,
} from 'lucide-react';
import { PageId, PublicPageId } from '../types';
import { useShopBot } from '../context/ShopBotContext';
import { ProductThumb } from './ProductThumb';
import { FeaturesPage } from './site/FeaturesPage';
import { HowItWorksPage } from './site/HowItWorksPage';
import { SiteChannelsPage } from './site/SiteChannelsPage';
import { SiteWorkflowPage } from './site/SiteWorkflowPage';

interface LandingViewProps {
  activeSitePage: PublicPageId;
  onSelectSitePage: (page: PublicPageId) => void;
  onNavigate: (page: PageId) => void;
}

const SITE_NAV_ITEMS: { id: PublicPageId; label: string }[] = [
  { id: 'features', label: 'Features' },
  { id: 'how-it-works', label: 'How It Works' },
  { id: 'channels', label: 'Channels' },
  { id: 'workflow', label: 'Workflow' },
];

export function LandingView({
  activeSitePage,
  onSelectSitePage,
  onNavigate,
}: LandingViewProps) {
  const { state } = useShopBot();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mxProduct = state.products.find((p) => p.sku === 'MX-MASTER-3');
  const threshold = state.settings.confidenceThreshold.toFixed(2);

  const handleSiteNav = (page: PublicPageId) => {
    onSelectSitePage(page);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-dark-surface text-dark-on-surface">
      {/* Top Site Navigation */}
      <header className="sticky top-0 z-30 border-b border-dark-outline-variant bg-dark-surface-container-low px-gutter-xl py-gutter-md">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => handleSiteNav('home')}
            className="flex items-center gap-gutter-sm cursor-pointer whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary rounded"
          >
            <span className="w-8 h-8 rounded bg-dark-primary-container text-dark-on-primary-container flex items-center justify-center shrink-0">
              <Bot className="w-[18px] h-[18px]" strokeWidth={2.2} />
            </span>
            <span className="font-headline text-title-md text-dark-on-surface">Shop Bot</span>
          </button>

          <nav aria-label="Site navigation" className="hidden md:flex items-center gap-6">
            {SITE_NAV_ITEMS.map((item) => {
              const isActive = activeSitePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSiteNav(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative py-1 font-label text-label-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'text-dark-on-surface after:absolute after:left-0 after:right-0 after:-bottom-[17px] after:h-[2px] after:bg-dark-primary'
                      : 'text-dark-on-surface-variant hover:text-dark-on-surface'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-gutter-sm shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="hidden sm:inline-flex px-gutter-lg py-gutter-xs rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:opacity-90 transition-opacity duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Dashboard
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden p-2 rounded border border-dark-outline-variant text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-dark-surface-container cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile site navigation"
            className="md:hidden max-w-6xl mx-auto pt-gutter-md mt-gutter-md border-t border-dark-outline-variant flex flex-col gap-gutter-xs"
          >
            {SITE_NAV_ITEMS.map((item) => {
              const isActive = activeSitePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSiteNav(item.id)}
                  className={`w-full text-left px-gutter-md py-gutter-sm rounded font-label text-label-md transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-dark-surface-container-high text-dark-primary border border-dark-outline-variant'
                      : 'text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-dark-surface-container'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onNavigate('dashboard');
              }}
              className="sm:hidden mt-gutter-xs w-full px-gutter-lg py-gutter-sm rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg cursor-pointer"
            >
              Open Dashboard
            </button>
          </nav>
        )}
      </header>

      {/* Main Content */}
      <main id="top" className="flex-1 flex flex-col">
        {activeSitePage === 'features' && (
          <FeaturesPage onNavigate={onNavigate} onSelectSitePage={handleSiteNav} />
        )}
        {activeSitePage === 'how-it-works' && (
          <HowItWorksPage onNavigate={onNavigate} onSelectSitePage={handleSiteNav} />
        )}
        {activeSitePage === 'channels' && (
          <SiteChannelsPage onNavigate={onNavigate} onSelectSitePage={handleSiteNav} />
        )}
        {activeSitePage === 'workflow' && (
          <SiteWorkflowPage onNavigate={onNavigate} onSelectSitePage={handleSiteNav} />
        )}

        {activeSitePage === 'home' && (
          <>
            {/* Hero Section */}
            <section className="px-gutter-xl py-section border-b border-dark-outline-variant">
              <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
                {/* Hero Copy */}
                <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
                  <div className="inline-flex items-center gap-gutter-xs self-start px-gutter-sm py-gutter-xs rounded-full bg-success-container text-on-success-container">
                    <span className="font-label text-label-sm">
                      Messenger · Instagram · Telegram
                    </span>
                  </div>

                  <h1 className="font-headline text-display-md text-dark-on-surface text-balance max-w-xl">
                    Auto-reply every customer chat with live stock accuracy.
                  </h1>

                  <p className="font-body text-body-md text-dark-on-surface-variant text-pretty max-w-prose">
                    Shop Bot listens to text, Khmer or English voice notes, and product photos
                    across Messenger, Instagram, and Telegram. It checks your PostgreSQL inventory
                    in real time—replying automatically when confident, or pinging you on Telegram
                    for one-tap approval.
                  </p>

                  <div className="flex flex-wrap items-center gap-gutter-md pt-gutter-xs">
                    <button
                      type="button"
                      onClick={() => onNavigate('dashboard')}
                      className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:opacity-90 transition-opacity duration-150 whitespace-nowrap cursor-pointer"
                    >
                      <LayoutDashboard className="w-[18px] h-[18px]" />
                      <span>Launch Operations Dashboard</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSiteNav('workflow')}
                      className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface font-label text-label-md hover:bg-dark-surface-container-highest transition-colors duration-150 whitespace-nowrap cursor-pointer"
                    >
                      <span>See Pipeline Flow</span>
                    </button>
                  </div>

                  {/* Key Trust Stats */}
                  <div className="grid grid-cols-3 gap-gutter-lg pt-gutter-lg border-t border-dark-outline-variant max-w-lg">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-headline text-headline-md text-dark-on-surface tabular-nums">
                        1.8s
                      </span>
                      <span className="font-body text-body-sm text-dark-on-surface-variant">
                        Avg. reply speed
                      </span>
                    </div>
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-headline text-headline-md text-success tabular-nums">
                        &gt;= {threshold}
                      </span>
                      <span className="font-body text-body-sm text-dark-on-surface-variant">
                        Confidence gate
                      </span>
                    </div>
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-headline text-headline-md text-info tabular-nums">
                        3 Channels
                      </span>
                      <span className="font-body text-body-sm text-dark-on-surface-variant">
                        Unified inbox
                      </span>
                    </div>
                  </div>
                </div>

                {/* Hero Interactive Product Card */}
                <div id="demo" className="lg:col-span-5">
                  <div className="rounded-md bg-dark-surface-container-low border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
                    <div className="flex items-center justify-between pb-gutter-sm border-b border-dark-outline-variant">
                      <div className="flex items-center gap-gutter-sm">
                        <MessageCircle className="w-[18px] h-[18px] text-info" />
                        <span className="font-label text-label-lg text-dark-on-surface">
                          Live Messenger Reply
                        </span>
                      </div>
                      <span className="font-mono text-label-sm text-success tabular-nums">
                        95% confident
                      </span>
                    </div>

                    {/* Customer Voice Note */}
                    <div className="rounded bg-dark-surface-container-high border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-label text-label-sm text-dark-on-surface-variant">
                          Customer · Sreypov
                        </span>
                        <span className="font-mono text-mono-sm text-warning tabular-nums">
                          voice.decode 0:12
                        </span>
                      </div>
                      <p className="khmer-text text-body-md text-dark-on-surface">
                        បង MX Master 3 មានអត់បង? តម្លៃប៉ុន្មានដែរ?
                      </p>
                    </div>

                    {/* Stock Match Strip */}
                    <div className="rounded-sm bg-dark-surface-container border border-dark-primary px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm">
                      <div className="flex items-center gap-gutter-sm min-w-0">
                        <Database className="w-4 h-4 text-dark-primary shrink-0" />
                        <span className="font-mono text-mono-sm text-dark-on-surface truncate">
                          shop.match: MX-MASTER-3
                        </span>
                      </div>
                      <span className="font-label text-label-sm text-success tabular-nums whitespace-nowrap shrink-0">
                        {mxProduct?.qty ?? 4} in stock · ${(mxProduct?.price ?? 109).toFixed(0)}
                      </span>
                    </div>

                    {/* Bot Reply */}
                    <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
                      <div className="flex items-center gap-gutter-xs">
                        <Bot className="w-4 h-4 text-info" />
                        <span className="font-label text-label-sm text-info">
                          Auto-Replied (Shop Bot)
                        </span>
                      </div>
                      <p className="khmer-text text-body-md text-dark-on-surface">
                        សួស្តីបង! Logitech MX Master 3 Mouse មានក្នុងស្តុកស្រាប់ តម្លៃ $
                        {(mxProduct?.price ?? 109).toFixed(0)} ធានា 1 ឆ្នាំ និងដឹកជញ្ជូនឥតគិតថ្លៃ។
                      </p>
                      <div className="flex items-center gap-gutter-md pt-gutter-xs">
                        <ProductThumb
                          src={mxProduct?.image}
                          alt="Logitech MX Master 3"
                          className="w-16 h-12"
                        />
                        <div className="flex flex-col">
                          <span className="font-label text-label-md text-dark-on-surface">
                            Logitech MX Master 3
                          </span>
                          <span className="font-mono text-label-sm text-success">
                            Same-day delivery
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Features Bento Grid */}
            <section className="px-gutter-xl py-section border-b border-dark-outline-variant bg-dark-surface-container-low">
              <div className="max-w-6xl mx-auto flex flex-col gap-gutter-xl">
                <div className="flex flex-wrap items-end justify-between gap-gutter-md">
                  <div className="flex flex-col gap-gutter-sm max-w-2xl">
                    <h2 className="font-headline text-headline-md text-dark-on-surface">
                      Built for real retail chats, not generic chatbots.
                    </h2>
                    <p className="font-body text-body-md text-dark-on-surface-variant">
                      Every message passes through deduplication, multimodal AI understanding, and
                      live PostgreSQL stock verification before a single word is sent.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSiteNav('features')}
                    className="inline-flex items-center gap-1.5 font-label text-label-md text-dark-primary hover:underline cursor-pointer"
                  >
                    <span>Explore all features</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
                  <article className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-sm">
                    <div className="flex items-center justify-between">
                      <Network className="w-6 h-6 text-info" />
                      <span className="font-mono text-mono-sm text-dark-on-surface-variant">
                        message.in
                      </span>
                    </div>
                    <h3 className="font-headline text-title-md text-dark-on-surface">
                      Unified Messenger, Instagram &amp; Telegram Inbox
                    </h3>
                    <p className="font-body text-body-md text-dark-on-surface-variant">
                      Receives webhooks from all three platforms, normalizes thread IDs and media
                      URLs, and deduplicates message IDs so customers never receive double replies.
                    </p>
                  </article>

                  <article className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-sm">
                    <div className="flex items-center justify-between">
                      <Mic className="w-6 h-6 text-warning" />
                      <span className="font-mono text-mono-sm text-dark-on-surface-variant">
                        voice.decode · photo.scan
                      </span>
                    </div>
                    <h3 className="font-headline text-title-md text-dark-on-surface">
                      Khmer &amp; English Voice Notes + Photo Search
                    </h3>
                    <p className="font-body text-body-md text-dark-on-surface-variant">
                      Powered by faster-whisper and visual product embeddings to transcribe
                      bilingual voice messages and identify exact hardware models from customer
                      photos.
                    </p>
                  </article>

                  <article className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-sm">
                    <div className="flex items-center justify-between">
                      <Package className="w-6 h-6 text-dark-primary" />
                      <span className="font-mono text-mono-sm text-dark-on-surface-variant">
                        shop.match
                      </span>
                    </div>
                    <h3 className="font-headline text-title-md text-dark-on-surface">
                      Live PostgreSQL Stock &amp; Pricing Lookup
                    </h3>
                    <p className="font-body text-body-md text-dark-on-surface-variant">
                      Queries your Drizzle-managed PostgreSQL catalog by SKU, product name, or specs
                      to return accurate unit counts, USD pricing, and delivery notes.
                    </p>
                  </article>

                  <article className="rounded-md bg-dark-surface-container border border-warning p-gutter-lg flex flex-col gap-gutter-sm">
                    <div className="flex items-center justify-between">
                      <Headphones className="w-6 h-6 text-warning" />
                      <span className="font-mono text-mono-sm text-warning">ask.owner</span>
                    </div>
                    <h3 className="font-headline text-title-md text-dark-on-surface">
                      Human-in-the-Loop Telegram Escalation
                    </h3>
                    <p className="font-body text-body-md text-dark-on-surface-variant">
                      When confidence drops below {threshold} or stock is zero, Shop Bot notifies
                      you on Telegram with inline Approve &amp; Send, Edit Reply, or Out of Stock
                      buttons.
                    </p>
                  </article>
                </div>
              </div>
            </section>

            {/* How It Works */}
            <section className="px-gutter-xl py-section border-b border-dark-outline-variant">
              <div className="max-w-6xl mx-auto flex flex-col gap-gutter-xl">
                <div className="flex flex-wrap items-end justify-between gap-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <h2 className="font-headline text-headline-md text-dark-on-surface">
                      How every customer message is handled
                    </h2>
                    <p className="font-body text-body-md text-dark-on-surface-variant">
                      Fast automated answers when clear, safe owner review when uncertain.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSiteNav('how-it-works')}
                    className="inline-flex items-center gap-1.5 font-label text-label-md text-dark-primary hover:underline cursor-pointer"
                  >
                    <span>See interactive walkthrough</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
                  <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
                    <span className="font-mono text-mono-sm text-info">Step 1</span>
                    <h3 className="font-headline text-title-md text-dark-on-surface">
                      Receive &amp; Understand
                    </h3>
                    <p className="font-body text-body-sm text-dark-on-surface-variant">
                      Ingest text, voice notes, and photos into unified thread context.
                    </p>
                  </div>
                  <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
                    <span className="font-mono text-mono-sm text-warning">Step 2</span>
                    <h3 className="font-headline text-title-md text-dark-on-surface">
                      Check Stock
                    </h3>
                    <p className="font-body text-body-sm text-dark-on-surface-variant">
                      Match SKU, specs, stock quantity, and USD price in PostgreSQL.
                    </p>
                  </div>
                  <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
                    <span className="font-mono text-mono-sm text-success">Step 3</span>
                    <h3 className="font-headline text-title-md text-dark-on-surface">
                      Confidence Gate
                    </h3>
                    <p className="font-body text-body-sm text-dark-on-surface-variant">
                      Score &gt;= {threshold} &amp; in stock auto-sends; otherwise escalates to
                      owner.
                    </p>
                  </div>
                  <div className="rounded bg-dark-surface-container border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
                    <span className="font-mono text-mono-sm text-dark-primary">Step 4</span>
                    <h3 className="font-headline text-title-md text-dark-on-surface">
                      Reply Customer
                    </h3>
                    <p className="font-body text-body-sm text-dark-on-surface-variant">
                      Dispatch bilingual reply and product photo back to original channel.
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Monorepo Stack Strip */}
            <section className="px-gutter-xl py-section bg-dark-surface-container-low">
              <div className="max-w-6xl mx-auto rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-gutter-lg">
                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-mono text-mono-sm text-success">shop-bot-platform</span>
                  <h2 className="font-headline text-title-md text-dark-on-surface">
                    Production Monorepo Architecture
                  </h2>
                  <p className="font-body text-body-sm text-dark-on-surface-variant">
                    Web Console (3000) · Express + Drizzle API (4141) · PostgreSQL 17 · FastAPI
                    ai_worker
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('dashboard')}
                  className="px-gutter-lg py-gutter-sm rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:opacity-90 transition-opacity duration-150 shrink-0 whitespace-nowrap cursor-pointer"
                >
                  Open Operations Dashboard
                </button>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-dark-outline-variant bg-dark-surface px-gutter-xl py-gutter-lg">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-lg">
            <button
              type="button"
              onClick={() => handleSiteNav('home')}
              className="font-body text-body-sm text-dark-on-surface-variant hover:text-dark-on-surface cursor-pointer"
            >
              Shop Bot Platform
            </button>
            <div className="flex flex-wrap items-center gap-gutter-md">
              {SITE_NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSiteNav(item.id)}
                  className="font-label text-label-sm text-dark-on-surface-variant hover:text-dark-on-surface cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <span className="font-mono text-mono-sm text-dark-on-surface-variant">
            API localhost:4141 · PostgreSQL 17
          </span>
        </div>
      </footer>
    </div>
  );
}
