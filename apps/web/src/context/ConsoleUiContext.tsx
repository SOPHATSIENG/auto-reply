'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';

interface ConsoleUiContextValue {
  selectedThreadId: string | null;
  selectedTicketId: string | null;
  webhookModalOpen: boolean;
  selectThread: (threadId: string) => void;
  selectTicket: (ticketId: string) => void;
  openWebhookModal: () => void;
  closeWebhookModal: () => void;
}

const ConsoleUiContext = createContext<ConsoleUiContextValue | null>(null);

export function ConsoleUiProvider({ children }: { children: ReactNode }) {
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [webhookModalOpen, setWebhookModalOpen] = useState(false);

  const value: ConsoleUiContextValue = {
    selectedThreadId,
    selectedTicketId,
    webhookModalOpen,
    selectThread: setSelectedThreadId,
    selectTicket: setSelectedTicketId,
    openWebhookModal: () => setWebhookModalOpen(true),
    closeWebhookModal: () => setWebhookModalOpen(false),
  };

  return <ConsoleUiContext.Provider value={value}>{children}</ConsoleUiContext.Provider>;
}

export function useConsoleUi(): ConsoleUiContextValue {
  const context = useContext(ConsoleUiContext);
  if (!context) {
    throw new Error('useConsoleUi must be used within ConsoleUiProvider');
  }
  return context;
}
