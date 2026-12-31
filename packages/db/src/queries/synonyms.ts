import { asc, desc, eq } from 'drizzle-orm';
import type { Database } from '../client';
import { products, synonyms } from '../schema';

export type SynonymRow = typeof synonyms.$inferSelect;

export interface InsertSynonymInput {
  id: string;
  label: string;
  phrases: string[];
  sku: string;
  boost: string;
  createdAt: Date;
}

export type InsertSynonymResult =
  | { status: 'created'; synonym: SynonymRow }
  | { status: 'product_not_found' };

// Newest rules first so newly added synonyms take matching precedence; seed rows created
// together keep their original syn-1..syn-4 order via the id tie-break.
export async function listSynonyms(db: Database): Promise<SynonymRow[]> {
  return db
    .select()
    .from(synonyms)
    .orderBy(desc(synonyms.createdAt), asc(synonyms.id));
}

export async function insertSynonym(
  db: Database,
  input: InsertSynonymInput
): Promise<InsertSynonymResult> {
  return db.transaction(async (tx) => {
    const productRows = await tx
      .select({ sku: products.sku })
      .from(products)
      .where(eq(products.sku, input.sku))
      .limit(1);
    if (!productRows[0]) {
      return { status: 'product_not_found' };
    }

    const [row] = await tx.insert(synonyms).values(input).returning();
    if (!row) {
      throw new Error(`Synonym insert returned no row for id ${input.id}.`);
    }
    return { status: 'created', synonym: row };
  });
}

export async function deleteSynonymById(
  db: Database,
  id: string
): Promise<SynonymRow | null> {
  const [row] = await db.delete(synonyms).where(eq(synonyms.id, id)).returning();
  return row ?? null;
}
