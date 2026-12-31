import { and, eq } from 'drizzle-orm';
import type { Database } from '../client';
import { approvalTickets, messages, threads, webhookEvents } from '../schema';
import type { ApprovalRow } from './approvals';
import type { MessageRow } from './threads';

export interface SimulatedMessageInput {
  id: string;
  externalMessageId: string;
  body: string;
  isVoice: boolean;
  voiceDuration: string | null;
  isPhoto: boolean;
  skuCard: {
    sku: string;
    name: string;
    price: number;
    qty: number;
    image?: string;
  } | null;
  pipelineTag: string | null;
}

export interface SimulatedApprovalInput {
  id: string;
  customerName: string;
  channel: string;
  badgeText: string;
  confidence: string;
  customerSummary: string;
  customerMessage: string;
  matchedSku: string | null;
  matchedLabel: string;
  matchedPriceUsd: string;
  stockQty: number;
  draftReply: string;
  isKhmer: boolean;
  status?: 'pending' | 'approved' | 'oos';
}

export interface SimulatedWebhookInput {
  channel: string;
  externalMessageId: string;
  payload: Record<string, unknown>;
  thread: {
    id: string;
    externalThreadId: string;
    customerName: string;
    channel: string;
    inputType: string;
    summary: string;
    matchedSku: string | null;
    matchedDisplay: string;
    confidence: string;
    status: 'Auto-Replied' | 'Pending Owner';
    pipelineTrace: { step: string; detail: string; tone: string }[];
  };
  customerMessage: SimulatedMessageInput;
  botMessage: SimulatedMessageInput;
  approval: SimulatedApprovalInput | null;
}

export type SimulatedWebhookOutcome =
  | {
      status: 'created';
      threadId: string;
      messages: MessageRow[];
      approval: ApprovalRow | null;
    }
  | { status: 'duplicate'; threadId: string | null };

// Dedup is enforced before any thread, message, or ticket is written: the webhook_events unique
// (channel, external_message_id) key rejects replays, and messages.external_message_id is unique
// as a second guard for the customer message itself.
export async function recordSimulatedWebhook(
  db: Database,
  input: SimulatedWebhookInput
): Promise<SimulatedWebhookOutcome> {
  return db.transaction(async (tx) => {
    const insertedEvents = await tx
      .insert(webhookEvents)
      .values({
        channel: input.channel,
        externalMessageId: input.externalMessageId,
        payload: input.payload,
      })
      .onConflictDoNothing({
        target: [webhookEvents.channel, webhookEvents.externalMessageId],
      })
      .returning({ id: webhookEvents.id });

    const event = insertedEvents[0];
    if (!event) {
      const existingMessage = await tx
        .select({ threadId: messages.threadId })
        .from(messages)
        .where(eq(messages.externalMessageId, input.externalMessageId))
        .limit(1);
      return { status: 'duplicate', threadId: existingMessage[0]?.threadId ?? null };
    }

    const now = new Date();

    // Reuse an existing thread when the caller provides a stable externalThreadId (e.g. "tg:<chat_id>").
    const existingThreads = await tx
      .select({ id: threads.id })
      .from(threads)
      .where(
        and(
          eq(threads.channel, input.thread.channel),
          eq(threads.externalThreadId, input.thread.externalThreadId)
        )
      )
      .limit(1)
      .for('update');
    const existingThread = existingThreads[0];
    const targetThreadId = existingThread ? existingThread.id : input.thread.id;

    if (existingThread) {
      await tx
        .update(threads)
        .set({
          customerName: input.thread.customerName,
          inputType: input.thread.inputType,
          summary: input.thread.summary,
          matchedSku: input.thread.matchedSku,
          matchedDisplay: input.thread.matchedDisplay,
          confidence: input.thread.confidence,
          status: input.thread.status,
          pipelineTrace: input.thread.pipelineTrace,
          updatedAt: now,
        })
        .where(eq(threads.id, targetThreadId));
    } else {
      await tx.insert(threads).values({
        id: targetThreadId,
        externalThreadId: input.thread.externalThreadId,
        customerName: input.thread.customerName,
        channel: input.thread.channel,
        inputType: input.thread.inputType,
        summary: input.thread.summary,
        matchedSku: input.thread.matchedSku,
        matchedDisplay: input.thread.matchedDisplay,
        confidence: input.thread.confidence,
        status: input.thread.status,
        pipelineTrace: input.thread.pipelineTrace,
        createdAt: now,
        updatedAt: now,
      });
    }

    const insertedMessages = await tx
      .insert(messages)
      .values([
        {
          id: input.customerMessage.id,
          threadId: targetThreadId,
          externalMessageId: input.customerMessage.externalMessageId,
          sender: 'customer',
          body: input.customerMessage.body,
          isVoice: input.customerMessage.isVoice,
          voiceDuration: input.customerMessage.voiceDuration,
          isPhoto: input.customerMessage.isPhoto,
          sentAt: now,
        },
        {
          id: input.botMessage.id,
          threadId: targetThreadId,
          sender: 'bot',
          body: input.botMessage.body,
          pipelineTag: input.botMessage.pipelineTag,
          skuCard: input.botMessage.skuCard,
          // Ensure bot replies always sort immediately after the customer message that triggered them.
          sentAt: new Date(now.getTime() + 1),
        },
      ])
      .returning();

    let approval: ApprovalRow | null = null;
    if (input.approval) {
      const [ticket] = await tx
        .insert(approvalTickets)
        .values({
          id: input.approval.id,
          threadId: targetThreadId,
          customerName: input.approval.customerName,
          channel: input.approval.channel,
          badgeText: input.approval.badgeText,
          confidence: input.approval.confidence,
          customerSummary: input.approval.customerSummary,
          customerMessage: input.approval.customerMessage,
          matchedSku: input.approval.matchedSku,
          matchedLabel: input.approval.matchedLabel,
          matchedPriceUsd: input.approval.matchedPriceUsd,
          stockQty: input.approval.stockQty,
          draftReply: input.approval.draftReply,
          status: input.approval.status ?? 'pending',
          isKhmer: input.approval.isKhmer,
          createdAt: now,
          ...(input.approval.status === 'approved' ? { resolvedAt: now } : {}),
        })
        .returning();
      approval = ticket ?? null;
    }

    await tx
      .update(webhookEvents)
      .set({ processedAt: now })
      .where(eq(webhookEvents.id, event.id));

    const threadMessages = await tx
      .select()
      .from(messages)
      .where(eq(messages.threadId, targetThreadId));
    return {
      status: 'created',
      threadId: targetThreadId,
      messages: insertedMessages.length > 0 ? insertedMessages : threadMessages,
      approval,
    };
  });
}
