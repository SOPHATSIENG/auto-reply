import { asc } from 'drizzle-orm';
import type { Database } from '../client';
import { replyTemplates } from '../schema';

export type ReplyTemplateRow = typeof replyTemplates.$inferSelect;
export type ReplyTemplateKey = ReplyTemplateRow['key'];

export interface UpsertReplyTemplateInput {
  key: ReplyTemplateKey;
  bodyKh: string;
  bodyEn: string;
}

export const REPLY_TEMPLATE_KEYS = ['instock', 'oos', 'payment'] as const;

export async function listReplyTemplates(db: Database): Promise<ReplyTemplateRow[]> {
  return db.select().from(replyTemplates).orderBy(asc(replyTemplates.key));
}

export async function upsertReplyTemplates(
  db: Database,
  inputs: UpsertReplyTemplateInput[]
): Promise<ReplyTemplateRow[]> {
  return db.transaction(async (tx) => {
    const updatedAt = new Date();
    const rows: ReplyTemplateRow[] = [];
    for (const input of inputs) {
      const [row] = await tx
        .insert(replyTemplates)
        .values({
          key: input.key,
          bodyKh: input.bodyKh,
          bodyEn: input.bodyEn,
          updatedAt,
        })
        .onConflictDoUpdate({
          target: replyTemplates.key,
          set: {
            bodyKh: input.bodyKh,
            bodyEn: input.bodyEn,
            updatedAt,
          },
        })
        .returning();
      if (!row) {
        throw new Error(`Reply template upsert returned no row for key ${input.key}.`);
      }
      rows.push(row);
    }
    return rows;
  });
}
