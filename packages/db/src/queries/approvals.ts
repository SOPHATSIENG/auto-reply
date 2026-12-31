import { asc, desc, eq, sql } from 'drizzle-orm';
import type { Database } from '../client';
import { approvalTickets, messages, products, threads } from '../schema';
import type { MessageRow, ThreadRow } from './threads';
import type { ProductRow } from './products';

export type ApprovalRow = typeof approvalTickets.$inferSelect;

const PENDING_FIRST = sql`case when ${approvalTickets.status} = 'pending' then 0 else 1 end`;

export async function listApprovalTickets(db: Database): Promise<ApprovalRow[]> {
  return db
    .select()
    .from(approvalTickets)
    .orderBy(PENDING_FIRST, desc(approvalTickets.createdAt), asc(approvalTickets.id));
}

export async function findApprovalById(db: Database, id: string): Promise<ApprovalRow | null> {
  const rows = await db
    .select()
    .from(approvalTickets)
    .where(eq(approvalTickets.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export async function findApprovalByThreadId(
  db: Database,
  threadId: string
): Promise<ApprovalRow | null> {
  const rows = await db
    .select()
    .from(approvalTickets)
    .where(eq(approvalTickets.threadId, threadId))
    .orderBy(desc(approvalTickets.createdAt), asc(approvalTickets.id))
    .limit(1);
  return rows[0] ?? null;
}

export interface ApproveApprovalInput {
  ticketId: string;
  editedReply: string;
  stockOverride: number;
  ownerMessageId: string;
}

export interface MarkOutOfStockInput {
  ticketId: string;
  ownerMessageId: string;
  buildOosReply: (ticket: {
    matchedLabel: string;
    matchedPriceUsd: string;
    isKhmer: boolean;
  }) => string;
}

export interface ApprovalResolution {
  ticket: ApprovalRow;
  previousBadgeText: string;
  thread: ThreadRow | null;
  message: MessageRow | null;
  product: ProductRow | null;
}

export type ApprovalActionOutcome =
  | ({ status: 'resolved' } & ApprovalResolution)
  | { status: 'not_found' }
  | { status: 'already_resolved' };

// Resolves the ticket's thread by explicit link first, then by customer name to preserve the
// prototype's behavior for legacy tickets that were created without a threadId.
async function findResolvableThread(
  tx: Parameters<Parameters<Database['transaction']>[0]>[0],
  ticket: ApprovalRow
): Promise<ThreadRow | null> {
  if (ticket.threadId) {
    const linked = await tx
      .select()
      .from(threads)
      .where(eq(threads.id, ticket.threadId))
      .for('update');
    if (linked[0]) return linked[0];
  }
  const byCustomer = await tx
    .select()
    .from(threads)
    .where(sql`lower(${threads.customerName}) = lower(${ticket.customerName})`)
    .orderBy(asc(threads.createdAt), asc(threads.id))
    .limit(1)
    .for('update');
  return byCustomer[0] ?? null;
}

export async function approveApprovalTicket(
  db: Database,
  input: ApproveApprovalInput
): Promise<ApprovalActionOutcome> {
  return db.transaction(async (tx) => {
    const lockedRows = await tx
      .select()
      .from(approvalTickets)
      .where(eq(approvalTickets.id, input.ticketId))
      .for('update');
    const ticket = lockedRows[0];
    if (!ticket) return { status: 'not_found' };
    if (ticket.status !== 'pending') return { status: 'already_resolved' };

    const now = new Date();

    let product: ProductRow | null = null;
    if (ticket.matchedSku) {
      const rows = await tx
        .update(products)
        .set({ stockQty: input.stockOverride, updatedAt: now })
        .where(eq(products.sku, ticket.matchedSku))
        .returning();
      product = rows[0] ?? null;
    }

    const [updatedTicket] = await tx
      .update(approvalTickets)
      .set({
        draftReply: input.editedReply,
        stockQty: input.stockOverride,
        status: 'approved',
        badgeText: 'Approved',
        resolvedNote: `Sent via ${ticket.channel}`,
        resolvedAt: now,
      })
      .where(eq(approvalTickets.id, ticket.id))
      .returning();
    if (!updatedTicket) {
      throw new Error(`Approval ticket ${ticket.id} disappeared during approval.`);
    }

    let thread: ThreadRow | null = null;
    let message: MessageRow | null = null;
    const targetThread = await findResolvableThread(tx, ticket);
    if (targetThread) {
      const [updatedThread] = await tx
        .update(threads)
        .set({ status: 'Owner Replied', updatedAt: now })
        .where(eq(threads.id, targetThread.id))
        .returning();
      thread = updatedThread ?? null;
      if (thread) {
        const [inserted] = await tx
          .insert(messages)
          .values({
            id: input.ownerMessageId,
            threadId: thread.id,
            sender: 'owner',
            body: input.editedReply,
            pipelineTag: 'owner.approved -> send',
            sentAt: now,
          })
          .returning();
        message = inserted ?? null;
      }
    }

    return {
      status: 'resolved',
      ticket: updatedTicket,
      previousBadgeText: ticket.badgeText,
      thread,
      message,
      product,
    };
  });
}

export async function markApprovalTicketOutOfStock(
  db: Database,
  input: MarkOutOfStockInput
): Promise<ApprovalActionOutcome> {
  return db.transaction(async (tx) => {
    const lockedRows = await tx
      .select()
      .from(approvalTickets)
      .where(eq(approvalTickets.id, input.ticketId))
      .for('update');
    const ticket = lockedRows[0];
    if (!ticket) return { status: 'not_found' };
    if (ticket.status !== 'pending') return { status: 'already_resolved' };

    const now = new Date();
    const oosReply = input.buildOosReply({
      matchedLabel: ticket.matchedLabel,
      matchedPriceUsd: ticket.matchedPriceUsd,
      isKhmer: ticket.isKhmer,
    });

    let product: ProductRow | null = null;
    if (ticket.matchedSku) {
      const rows = await tx
        .update(products)
        .set({ stockQty: 0, updatedAt: now })
        .where(eq(products.sku, ticket.matchedSku))
        .returning();
      product = rows[0] ?? null;
    }

    const [updatedTicket] = await tx
      .update(approvalTickets)
      .set({
        draftReply: oosReply,
        stockQty: 0,
        status: 'oos',
        badgeText: 'Out of Stock',
        resolvedNote: 'Marked Out of Stock',
        resolvedAt: now,
      })
      .where(eq(approvalTickets.id, ticket.id))
      .returning();
    if (!updatedTicket) {
      throw new Error(`Approval ticket ${ticket.id} disappeared during out-of-stock resolution.`);
    }

    let thread: ThreadRow | null = null;
    let message: MessageRow | null = null;
    const targetThread = await findResolvableThread(tx, ticket);
    if (targetThread) {
      const [updatedThread] = await tx
        .update(threads)
        .set({ status: 'Owner Replied', updatedAt: now })
        .where(eq(threads.id, targetThread.id))
        .returning();
      thread = updatedThread ?? null;
      if (thread) {
        const [inserted] = await tx
          .insert(messages)
          .values({
            id: input.ownerMessageId,
            threadId: thread.id,
            sender: 'owner',
            body: oosReply,
            pipelineTag: 'stock=0 -> oos.reply',
            sentAt: now,
          })
          .returning();
        message = inserted ?? null;
      }
    }

    return {
      status: 'resolved',
      ticket: updatedTicket,
      previousBadgeText: ticket.badgeText,
      thread,
      message,
      product,
    };
  });
}
