'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ShopBotProvider } from '../context/ShopBotContext';
import { ConsoleUiProvider, useConsoleUi } from '../context/ConsoleUiContext';
import { TestWebhookModal } from '../components/TestWebhookModal';
import { useAppNavigation } from '../lib/navigation';
import { LEGACY_HASH_ROUTES } from '../lib/routes';

function LegacyHashRedirect() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const hash = window.location.hash.replace('#', '').trim().toLowerCase();
    if (!hash) return;
    const target = LEGACY_HASH_ROUTES[hash] ?? '/dashboard';
    router.replace(target);
  }, [pathname, router]);

  return null;
}

function GlobalWebhookModal() {
  const { webhookModalOpen, closeWebhookModal, selectThread } = useConsoleUi();
  const { navigate } = useAppNavigation();

  return (
    <TestWebhookModal
      open={webhookModalOpen}
      onClose={closeWebhookModal}
      onNavigate={navigate}
      onSelectThread={selectThread}
    />
  );
}

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ShopBotProvider>
      <ConsoleUiProvider>
        <LegacyHashRedirect />
        {children}
        <GlobalWebhookModal />
      </ConsoleUiProvider>
    </ShopBotProvider>
  );
}
