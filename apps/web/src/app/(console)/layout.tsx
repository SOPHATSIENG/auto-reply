'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Sidebar } from '@/components/Sidebar';
import { useShopBot } from '@/context/ShopBotContext';
import { useAppNavigation } from '@/lib/navigation';
import { pageIdFromPathname } from '@/lib/routes';

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { navigate } = useAppNavigation();
  const { hasLoaded, isLoading, loadError, refreshWorkspace } = useShopBot();
  const activePage = pageIdFromPathname(pathname);

  if (!hasLoaded) {
    return (
      <div className="min-h-screen flex flex-col bg-dark-surface text-dark-on-surface">
        <main className="flex-1 flex items-center justify-center p-gutter-xl">
          {isLoading || !loadError ? (
            <section
              role="status"
              aria-busy="true"
              className="max-w-md w-full rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-sm"
            >
              <h1 className="font-headline text-title-md text-dark-on-surface">
                Loading workspace
              </h1>
              <p className="font-body text-body-sm text-dark-on-surface-variant">
                Fetching catalog, configuration, conversations, approvals, and orders from the Shop
                Bot API…
              </p>
            </section>
          ) : (
            <section
              role="alert"
              className="max-w-md w-full rounded-md border border-dark-error bg-dark-error-container p-gutter-lg flex flex-col gap-gutter-sm"
            >
              <h1 className="font-headline text-title-md text-dark-on-error-container">
                Workspace unavailable
              </h1>
              <p className="font-body text-body-sm text-dark-on-error-container">{loadError}</p>
              <div>
                <button
                  type="button"
                  onClick={() => void refreshWorkspace()}
                  disabled={isLoading}
                  className="px-gutter-md py-gutter-xs rounded-sm bg-dark-primary-container text-dark-on-primary-container font-label text-label-sm hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isLoading ? 'Retrying…' : 'Retry'}
                </button>
              </div>
            </section>
          )}
        </main>
      </div>
    );
  }

  const isViewportLocked = activePage === 'inbox' || activePage === 'catalog';

  return (
    <div
      className={`min-h-screen flex flex-col lg:flex-row bg-dark-surface text-dark-on-surface ${
        isViewportLocked ? 'xl:h-screen xl:overflow-hidden' : ''
      }`}
    >
      <Sidebar activePage={activePage} onNavigate={navigate} />
      <div
        className={`flex-1 flex flex-col min-w-0 ${
          isViewportLocked ? 'xl:min-h-0 xl:overflow-hidden' : ''
        }`}
      >
        {loadError && (
          <div
            role="alert"
            className="border-b border-dark-error bg-dark-error-container px-gutter-xl py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm"
          >
            <span className="font-body text-body-sm text-dark-on-error-container">
              Could not refresh workspace data: {loadError}
            </span>
            <button
              type="button"
              onClick={() => void refreshWorkspace()}
              disabled={isLoading}
              className="px-gutter-md py-gutter-xs rounded-sm bg-dark-primary-container text-dark-on-primary-container font-label text-label-sm hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {isLoading ? 'Retrying…' : 'Retry'}
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
