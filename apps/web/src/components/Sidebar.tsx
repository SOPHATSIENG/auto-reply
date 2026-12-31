import {
  Bot,
  GitBranch,
  Globe,
  Headphones,
  Languages,
  LayoutDashboard,
  MessageSquare,
  Network,
  Package,
  ReceiptText,
} from 'lucide-react';
import { PageId } from '../types';
import { useShopBot } from '../context/ShopBotContext';

interface SidebarProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
}

interface NavItem {
  id: PageId;
  label: string;
  icon: typeof LayoutDashboard;
  accent?: string;
  badge?: number;
}

export function Sidebar({ activePage, onNavigate }: SidebarProps) {
  const { isLoading, loadError, pendingCount } = useShopBot();

  const items: NavItem[] = [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    {
      id: 'approvals',
      label: 'Owner Approvals',
      icon: Headphones,
      accent: 'text-warning',
      badge: pendingCount,
    },
    { id: 'inbox', label: 'Live Inbox', icon: MessageSquare },
    { id: 'catalog', label: 'Catalog & Stock', icon: Package },
    { id: 'orders', label: 'Orders & Payments', icon: ReceiptText },
    { id: 'templates', label: 'Reply Templates', icon: Languages },
    { id: 'channels', label: 'Channels', icon: Network },
    { id: 'workflow', label: 'Workflow Studio', icon: GitBranch },
  ];

  return (
    <aside className="w-full lg:w-60 shrink-0 border-b lg:border-b-0 lg:border-r border-dark-outline-variant bg-dark-surface-container-low flex flex-col justify-between p-gutter-md gap-gutter-lg">
      <div className="flex flex-col gap-gutter-lg">
        {/* Brand */}
        <div className="flex items-center justify-between px-gutter-xs">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="flex items-center gap-gutter-sm text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-dark-primary rounded"
          >
            <div className="w-8 h-8 rounded bg-dark-primary-container text-dark-on-primary-container flex items-center justify-center shrink-0">
              <Bot className="w-[18px] h-[18px]" strokeWidth={2.2} />
            </div>
            <div className="flex flex-col">
              <span className="font-headline text-title-md text-dark-on-surface leading-tight whitespace-nowrap">
                Shop Bot
              </span>
              <span className="font-mono text-label-sm text-dark-on-surface-variant whitespace-nowrap">
                Admin Console
              </span>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            title="View Public Landing Website"
            aria-label="View Public Landing Website"
            className="p-1.5 rounded text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-dark-surface-container transition-colors duration-150 cursor-pointer"
          >
            <Globe className="w-4 h-4" />
          </button>
        </div>

        {/* Nav Links */}
        <nav
          aria-label="Dashboard sections"
          className="flex flex-row lg:flex-col gap-gutter-xs overflow-x-auto pb-1 lg:pb-0"
        >
          {items.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`inline-flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded font-label text-label-md transition-colors duration-150 shrink-0 cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface'
                    : 'border border-transparent text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-dark-surface-container'
                }`}
              >
                <span className="inline-flex items-center gap-gutter-sm">
                  <Icon
                    className={`w-[17px] h-[17px] shrink-0 ${
                      isActive ? 'text-dark-primary' : item.accent ?? ''
                    }`}
                  />
                  <span>{item.label}</span>
                </span>
                {typeof item.badge === 'number' && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full font-mono text-[11px] leading-none tabular-nums ${
                      item.badge > 0
                        ? 'bg-warning-container text-on-warning-container'
                        : 'bg-dark-surface-container text-dark-on-surface-variant'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Health Block & Website Link */}
      <div className="hidden lg:flex flex-col gap-gutter-sm">
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="inline-flex items-center justify-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded border border-dark-outline-variant text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-dark-surface-container font-label text-label-sm transition-colors duration-150 cursor-pointer"
        >
          <Globe className="w-3.5 h-3.5" />
          <span>Landing Website</span>
        </button>

        <div className="flex flex-col gap-gutter-xs p-gutter-sm rounded bg-dark-surface-container border border-dark-outline-variant">
          <div className="flex items-center gap-gutter-xs">
            <span
              className={`w-2 h-2 rounded-full ${
                loadError ? 'bg-dark-error' : isLoading ? 'bg-info' : 'bg-success'
              }`}
              aria-hidden="true"
            />
            <span
              className={`font-label text-label-sm ${
                loadError
                  ? 'text-dark-error'
                  : isLoading
                    ? 'text-info'
                    : 'text-success'
              }`}
            >
              {loadError ? 'Refresh failed' : isLoading ? 'Refreshing…' : 'Workspace loaded'}
            </span>
          </div>
          <span className="font-mono text-mono-sm text-dark-on-surface-variant">
            Loaded via /api/backend
          </span>
        </div>
      </div>
    </aside>
  );
}
