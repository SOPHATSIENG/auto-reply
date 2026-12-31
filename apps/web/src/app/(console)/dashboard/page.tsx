'use client';

import { DashboardView } from '@/components/DashboardView';
import { useConsoleUi } from '@/context/ConsoleUiContext';
import { useAppNavigation } from '@/lib/navigation';

export default function DashboardPage() {
  const { navigate } = useAppNavigation();
  const { openWebhookModal, selectThread, selectTicket } = useConsoleUi();

  return (
    <DashboardView
      onNavigate={navigate}
      onOpenWebhookModal={openWebhookModal}
      onSelectThread={selectThread}
      onSelectTicket={selectTicket}
    />
  );
}
