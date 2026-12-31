'use client';

import { ApprovalsView } from '@/components/ApprovalsView';
import { useConsoleUi } from '@/context/ConsoleUiContext';

export default function ApprovalsPage() {
  const { selectedTicketId, selectTicket } = useConsoleUi();
  return <ApprovalsView selectedTicketId={selectedTicketId} onSelectTicket={selectTicket} />;
}
