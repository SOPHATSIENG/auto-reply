'use client';

import { WorkflowView } from '@/components/WorkflowView';
import { useConsoleUi } from '@/context/ConsoleUiContext';
import { useAppNavigation } from '@/lib/navigation';

export default function WorkflowPage() {
  const { navigate } = useAppNavigation();
  const { openWebhookModal } = useConsoleUi();

  return <WorkflowView onOpenWebhookModal={openWebhookModal} onNavigate={navigate} />;
}
