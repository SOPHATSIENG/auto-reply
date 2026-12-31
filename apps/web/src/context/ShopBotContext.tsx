'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Channel, Product, ShopBotState } from '../types';
import { INITIAL_STATE } from '../data/initialData';
import {
  ApiClientError,
  approveApprovalTicket,
  confirmOrderPayment as confirmOrderPaymentRequest,
  deleteThread as deleteThreadRequest,
  dispatchOrderRecord,
  fetchThreads,
  fetchWorkspace,
  markApprovalOutOfStock,
  parseRealtimeApprovalEvent,
  parseRealtimeThreadDeletedEvent,
  parseRealtimeThreadEvent,
  postWebhookSimulation,
  sendManualReply as sendManualReplyRequest,
  type ApprovalResolution,
  type OrderCycleResult,
} from '../lib/api';
import { REALTIME_EVENTS, createInboxSocket } from '../lib/realtime';

const STORAGE_KEY = 'shop_bot_state_v1';

export interface WebhookSimulationInput {
  customer: string;
  channel: Channel;
  inputType: 'Text' | 'Voice 0:09' | 'Photo' | 'Voice + Photo';
  message: string;
}

export interface WebhookSimulationResult {
  matchedProduct?: Product;
  confidence: number;
  routedTo: 'auto-reply' | 'ask-owner';
  replyText: string;
  threadId: string;
  deduplicated: boolean;
}

interface StoredCounters {
  messagesTodayBase: number;
  autoRepliedBase: number;
}

interface ShopBotContextValue {
  state: ShopBotState;
  pendingCount: number;
  hasLoaded: boolean;
  isLoading: boolean;
  isRealtimeConnected: boolean;
  loadError: string | null;
  refreshWorkspace: () => Promise<void>;
  refreshThreads: () => Promise<void>;
  approveTicket: (
    ticketId: string,
    editedReply: string,
    stockOverride: number,
    imageDataUrl?: string
  ) => Promise<ApprovalResolution>;
  markTicketOutOfStock: (ticketId: string) => Promise<ApprovalResolution>;
  sendManualReply: (threadId: string, text: string) => Promise<void>;
  deleteThread: (threadId: string) => Promise<void>;
  confirmOrderPayment: (orderId: string) => Promise<OrderCycleResult>;
  dispatchOrder: (orderId: string) => Promise<OrderCycleResult>;
  simulateWebhook: (input: WebhookSimulationInput) => Promise<WebhookSimulationResult>;
}

const ShopBotContext = createContext<ShopBotContextValue | null>(null);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Before the workspace API responds, public-site components still read structural defaults from
// state (threshold, channel keys, templates). Keep the shape valid but never present mock records
// as loaded data.
function createFallbackState(): ShopBotState {
  return {
    ...INITIAL_STATE,
    products: [],
    approvals: [],
    threads: [],
    orders: [],
    synonyms: [],
  };
}

function toCounter(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return Math.floor(value);
}

// Legacy builds stored the whole mock state under the same key. Only the demo counters still live
// in localStorage; everything else now comes from the workspace API.
function readStoredCounters(): StoredCounters | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    const messagesTodayBase = toCounter(parsed.messagesTodayBase);
    const autoRepliedBase = toCounter(parsed.autoRepliedBase);
    if (messagesTodayBase === null || autoRepliedBase === null) return null;
    return { messagesTodayBase, autoRepliedBase };
  } catch {
    return null;
  }
}

function describeWorkspaceError(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  return 'Could not load workspace data from the Shop Bot API.';
}

export function interpolateTemplate(
  template: string,
  product: { name: string; qty: number; price: number; deliveryNote: string },
  phnomPenhFee: number
): string {
  const deliveryText =
    product.deliveryNote || `Same-day Phnom Penh ($${phnomPenhFee.toFixed(2)})`;
  return template
    .replace(/\{\{product_name\}\}/g, product.name)
    .replace(/\{\{stock_qty\}\}/g, String(product.qty))
    .replace(/\{\{price_usd\}\}/g, `$${product.price.toFixed(2)}`)
    .replace(/\{\{delivery_note\}\}/g, deliveryText);
}

export function matchMessageToProduct(
  message: string,
  products: Product[],
  synonyms: ShopBotState['synonyms']
): { product?: Product; confidence: number; matchedRule?: string } {
  const normalized = message.trim().toLowerCase();
  if (!normalized) return { confidence: 0.42 };

  for (const rule of synonyms) {
    for (const phrase of rule.phrases) {
      const p = phrase.trim().toLowerCase();
      if (p && normalized.includes(p)) {
        const product = products.find((item) => item.sku === rule.sku);
        if (product) {
          const score = Math.min(0.98, Number((0.78 + rule.boost).toFixed(2)));
          return { product, confidence: score, matchedRule: rule.label };
        }
      }
    }
  }

  for (const product of products) {
    const skuLower = product.sku.toLowerCase();
    const nameTokens = product.name
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 2);
    if (normalized.includes(skuLower)) {
      return { product, confidence: 0.96, matchedRule: product.sku };
    }
    const hits = nameTokens.filter((token) => normalized.includes(token));
    if (hits.length >= 2) {
      return { product, confidence: 0.91, matchedRule: product.name };
    }
    if (hits.length === 1) {
      return { product, confidence: 0.74, matchedRule: hits[0] };
    }
  }

  return { confidence: 0.58 };
}

export function ShopBotProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ShopBotState>(createFallbackState);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRealtimeConnected, setIsRealtimeConnected] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [countersReady, setCountersReady] = useState(false);
  const requestSeq = useRef(0);
  const threadsRefreshInFlight = useRef(false);
  const hasConnectedOnce = useRef(false);

  const refreshThreads = useCallback(async (): Promise<void> => {
    if (threadsRefreshInFlight.current) return;
    threadsRefreshInFlight.current = true;
    try {
      const threads = await fetchThreads();
      setState((prev) => ({ ...prev, threads }));
    } catch {
      // Keep the current threads visible during transient background poll errors.
    } finally {
      threadsRefreshInFlight.current = false;
    }
  }, []);

  const refreshWorkspace = useCallback(async (): Promise<void> => {
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    setIsLoading(true);
    try {
      const workspace = await fetchWorkspace();
      if (seq !== requestSeq.current) return;
      setState((prev) => ({
        products: workspace.products,
        approvals: workspace.approvals,
        threads: workspace.threads,
        orders: workspace.orders,
        templates: workspace.templates,
        deliveryFees: workspace.deliveryFees,
        synonyms: workspace.synonyms,
        settings: {
          confidenceThreshold: workspace.confidenceThreshold,
          ownerTelegramId: workspace.ownerTelegramId,
          channels: workspace.channels,
        },
        messagesTodayBase: prev.messagesTodayBase,
        autoRepliedBase: prev.autoRepliedBase,
      }));
      setHasLoaded(true);
      setLoadError(null);
    } catch (error) {
      if (seq !== requestSeq.current) return;
      setLoadError(describeWorkspaceError(error));
    } finally {
      if (seq === requestSeq.current) setIsLoading(false);
    }
  }, []);

  // Read persisted demo counters after mount to avoid SSR hydration mismatches, then hydrate the
  // rest of the console from the API-backed workspace snapshot.
  useEffect(() => {
    const stored = readStoredCounters();
    if (stored) {
      setState((prev) => ({
        ...prev,
        messagesTodayBase: stored.messagesTodayBase,
        autoRepliedBase: stored.autoRepliedBase,
      }));
    }
    setCountersReady(true);
    void refreshWorkspace();
  }, [refreshWorkspace]);

  useEffect(() => {
    if (!countersReady) return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          messagesTodayBase: state.messagesTodayBase,
          autoRepliedBase: state.autoRepliedBase,
        })
      );
    } catch {
      // Ignore quota errors.
    }
  }, [countersReady, state.messagesTodayBase, state.autoRepliedBase]);

  useEffect(() => {
    const handleFocus = () => {
      void refreshWorkspace();
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [refreshWorkspace]);

  // Real-time inbox/approval sync over Socket.IO. Reconnects automatically and re-fetches threads
  // after a drop so no incoming messages are missed.
  useEffect(() => {
    const socket = createInboxSocket();

    const handleConnect = () => {
      setIsRealtimeConnected(true);
      if (hasConnectedOnce.current) {
        void refreshThreads();
      } else {
        hasConnectedOnce.current = true;
      }
    };

    const handleDisconnect = () => {
      setIsRealtimeConnected(false);
    };

    const handleThreadUpdated = (payload: unknown) => {
      const updated = parseRealtimeThreadEvent(payload);
      if (!updated) return;
      setState((prev) => ({
        ...prev,
        threads: [updated, ...prev.threads.filter((thread) => thread.id !== updated.id)],
      }));
    };

    const handleThreadDeleted = (payload: unknown) => {
      const threadId = parseRealtimeThreadDeletedEvent(payload);
      if (!threadId) return;
      setState((prev) => ({
        ...prev,
        threads: prev.threads.filter((thread) => thread.id !== threadId),
      }));
    };

    const handleApprovalUpdated = (payload: unknown) => {
      const updated = parseRealtimeApprovalEvent(payload);
      if (!updated) return;
      setState((prev) => {
        const exists = prev.approvals.some((item) => item.id === updated.id);
        return {
          ...prev,
          approvals: exists
            ? prev.approvals.map((item) => (item.id === updated.id ? updated : item))
            : [updated, ...prev.approvals],
        };
      });
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleDisconnect);
    socket.on(REALTIME_EVENTS.threadUpdated, handleThreadUpdated);
    socket.on(REALTIME_EVENTS.threadDeleted, handleThreadDeleted);
    socket.on(REALTIME_EVENTS.approvalUpdated, handleApprovalUpdated);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleDisconnect);
      socket.off(REALTIME_EVENTS.threadUpdated, handleThreadUpdated);
      socket.off(REALTIME_EVENTS.threadDeleted, handleThreadDeleted);
      socket.off(REALTIME_EVENTS.approvalUpdated, handleApprovalUpdated);
      socket.disconnect();
    };
  }, [refreshThreads]);

  const pendingCount = state.approvals.filter((t) => t.status === 'pending').length;

  const approveTicket = async (
    ticketId: string,
    editedReply: string,
    stockOverride: number,
    imageDataUrl?: string
  ): Promise<ApprovalResolution> => {
    const result = await approveApprovalTicket(
      ticketId,
      editedReply,
      stockOverride,
      imageDataUrl
    );
    await refreshWorkspace();
    return result;
  };

  const markTicketOutOfStock = async (ticketId: string): Promise<ApprovalResolution> => {
    const result = await markApprovalOutOfStock(ticketId);
    await refreshWorkspace();
    return result;
  };

  const sendManualReply = async (threadId: string, text: string): Promise<void> => {
    const updatedThread = await sendManualReplyRequest(threadId, text);
    setState((prev) => ({
      ...prev,
      threads: prev.threads.map((thread) => (thread.id === updatedThread.id ? updatedThread : thread)),
    }));
  };

  const deleteThread = async (threadId: string): Promise<void> => {
    await deleteThreadRequest(threadId);
    setState((prev) => ({
      ...prev,
      threads: prev.threads.filter((thread) => thread.id !== threadId),
    }));
  };

  const confirmOrderPayment = async (orderId: string): Promise<OrderCycleResult> => {
    const result = await confirmOrderPaymentRequest(orderId);
    await refreshWorkspace();
    return result;
  };

  const dispatchOrder = async (orderId: string): Promise<OrderCycleResult> => {
    const result = await dispatchOrderRecord(orderId);
    await refreshWorkspace();
    return result;
  };

  const simulateWebhook = async (
    input: WebhookSimulationInput
  ): Promise<WebhookSimulationResult> => {
    const result = await postWebhookSimulation({
      customer: input.customer,
      channel: input.channel,
      input_type: input.inputType,
      message: input.message,
    });
    if (!result.deduplicated) {
      setState((prev) => ({
        ...prev,
        messagesTodayBase: prev.messagesTodayBase + 1,
        autoRepliedBase:
          prev.autoRepliedBase + (result.routedTo === 'auto-reply' ? 1 : 0),
      }));
    }
    await refreshWorkspace();
    return {
      matchedProduct: result.matchedProduct ?? undefined,
      confidence: result.confidence,
      routedTo: result.routedTo,
      replyText: result.replyText,
      threadId: result.threadId,
      deduplicated: result.deduplicated,
    };
  };

  return (
    <ShopBotContext.Provider
      value={{
        state,
        pendingCount,
        hasLoaded,
        isLoading,
        isRealtimeConnected,
        loadError,
        refreshWorkspace,
        refreshThreads,
        approveTicket,
        markTicketOutOfStock,
        sendManualReply,
        deleteThread,
        confirmOrderPayment,
        dispatchOrder,
        simulateWebhook,
      }}
    >
      {children}
    </ShopBotContext.Provider>
  );
}

export function useShopBot() {
  const ctx = useContext(ShopBotContext);
  if (!ctx) throw new Error('useShopBot must be used inside ShopBotProvider');
  return ctx;
}
