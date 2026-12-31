'use client';

import { InboxView } from '@/components/InboxView';
import { useConsoleUi } from '@/context/ConsoleUiContext';

export default function InboxPage() {
  const { selectedThreadId, selectThread } = useConsoleUi();
  return <InboxView selectedThreadId={selectedThreadId} onSelectThread={selectThread} />;
}
