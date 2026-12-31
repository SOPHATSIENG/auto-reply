import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, isNotNull } from 'drizzle-orm';
import type { Database } from '../client';
import { messages, threads } from '../schema';

export type ThreadRow = typeof threads.$inferSelect;
export type MessageRow = typeof messages.$inferSelect;

export interface ThreadWithMessages {
  thread: ThreadRow;
  messages: MessageRow[];
}

export async function listThreads(db: Database): Promise<ThreadWithMessages[]> {
  const threadRows = await db
    .select()
    .from(threads)
    .orderBy(desc(threads.updatedAt), asc(threads.id));
  const messageRows = await db
    .select()
    .from(messages)
    .orderBy(asc(messages.sentAt), asc(messages.id));

  const messagesByThread = new Map<string, MessageRow[]>();
  for (const row of messageRows) {
    const bucket = messagesByThread.get(row.threadId);
    if (bucket) bucket.push(row);
    else messagesByThread.set(row.threadId, [row]);
  }

  return threadRows.map((thread) => ({
    thread,
    messages: messagesByThread.get(thread.id) ?? [],
  }));
}

export async function findThreadById(
  db: Database,
  threadId: string
): Promise<ThreadWithMessages | null> {
  const threadRows = await db.select().from(threads).where(eq(threads.id, threadId)).limit(1);
  const thread = threadRows[0];
  if (!thread) return null;

  const messageRows = await db
    .select()
    .from(messages)
    .where(eq(messages.threadId, threadId))
    .orderBy(asc(messages.sentAt), asc(messages.id));
  return { thread, messages: messageRows };
}

export async function findRecentMessagesByExternalThread(
  db: Database,
  channel: string,
  externalThreadId: string,
  limit = 6
): Promise<{ sender: string; body: string }[]> {
  const threadRows = await db
    .select({ id: threads.id })
    .from(threads)
    .where(and(eq(threads.channel, channel), eq(threads.externalThreadId, externalThreadId)))
    .limit(1);
  const thread = threadRows[0];
  if (!thread) return [];

  const rows = await db
    .select({ sender: messages.sender, body: messages.body })
    .from(messages)
    .where(eq(messages.threadId, thread.id))
    .orderBy(desc(messages.sentAt), desc(messages.id))
    .limit(limit);
  return rows.reverse();
}

export async function findTelegramChatIdByThreadId(
  db: Database,
  threadId: string
): Promise<string | null> {
  const threadRows = await db
    .select({ channel: threads.channel, externalThreadId: threads.externalThreadId })
    .from(threads)
    .where(eq(threads.id, threadId))
    .limit(1);
  const thread = threadRows[0];
  if (!thread || thread.channel !== 'Telegram') return null;

  // New threads use deterministic externalThreadId "tg:<chat_id>".
  const fromThread = /^tg:(-?\d+)$/.exec(thread.externalThreadId);
  if (fromThread?.[1]) return fromThread[1];

  // Legacy threads stored "tg:<chat_id>:<message_id>" only on incoming customer messages.
  const messageRows = await db
    .select({ externalMessageId: messages.externalMessageId })
    .from(messages)
    .where(and(eq(messages.threadId, threadId), isNotNull(messages.externalMessageId)))
    .orderBy(desc(messages.sentAt), desc(messages.id))
    .limit(10);
  for (const row of messageRows) {
    const match = row.externalMessageId
      ? /^tg:(-?\d+):-?\d+$/.exec(row.externalMessageId)
      : null;
    if (match?.[1]) return match[1];
  }
  return null;
}

export interface AppendOwnerReplyInput {
  threadId: string;
  body: string;
  pipelineTag: string;
}

export async function deleteThreadById(
  db: Database,
  threadId: string
): Promise<{ id: string } | null> {
  const deleted = await db
    .delete(threads)
    .where(eq(threads.id, threadId))
    .returning({ id: threads.id });
  return deleted[0] ?? null;
}

export async function appendOwnerReply(
  db: Database,
  input: AppendOwnerReplyInput
): Promise<ThreadWithMessages | null> {
  return db.transaction(async (tx) => {
    const lockedRows = await tx
      .select()
      .from(threads)
      .where(eq(threads.id, input.threadId))
      .for('update');
    const existing = lockedRows[0];
    if (!existing) return null;

    const now = new Date();
    const [updated] = await tx
      .update(threads)
      .set({ status: 'Owner Replied', updatedAt: now })
      .where(eq(threads.id, input.threadId))
      .returning();
    if (!updated) {
      throw new Error(`Thread ${input.threadId} disappeared during owner reply.`);
    }

    await tx.insert(messages).values({
      id: `owner-${randomUUID()}`,
      threadId: input.threadId,
      sender: 'owner',
      body: input.body,
      pipelineTag: input.pipelineTag,
      sentAt: now,
    });

    const threadMessages = await tx
      .select()
      .from(messages)
      .where(eq(messages.threadId, input.threadId))
      .orderBy(asc(messages.sentAt), asc(messages.id));
    return { thread: updated, messages: threadMessages };
  });
}
