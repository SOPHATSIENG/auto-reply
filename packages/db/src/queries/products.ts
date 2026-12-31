import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Database } from '../client';
import { approvalTickets, orders, products } from '../schema';

export const MAX_STOCK_QTY = 2_147_483_647;

export type ProductRow = typeof products.$inferSelect;

export interface UpsertProductInput {
  sku: string;
  name: string;
  specs: string;
  priceUsd: string;
  stockQty?: number;
  deliveryNote: string;
  imageUrl: string | null;
}

export interface UpsertProductResult {
  product: ProductRow;
  created: boolean;
}

export type AdjustProductStockResult =
  | { status: 'updated'; product: ProductRow }
  | { status: 'not_found' }
  | { status: 'insufficient_stock'; available: number }
  | { status: 'stock_limit_exceeded' };

export type DeleteProductsResult = {
  deletedSkus: string[];
  blockedSkus: string[];
};

export async function deleteProductsBySkus(
  db: Database,
  rawSkus: string[]
): Promise<DeleteProductsResult> {
  const skus = [...new Set(rawSkus)];
  if (skus.length === 0) return { deletedSkus: [], blockedSkus: [] };

  return db.transaction(async (tx) => {
    const orderRefs = await tx
      .select({ sku: orders.sku })
      .from(orders)
      .where(inArray(orders.sku, skus));
    const approvalRefs = await tx
      .select({ sku: approvalTickets.matchedSku })
      .from(approvalTickets)
      .where(inArray(approvalTickets.matchedSku, skus));

    const blockedSet = new Set<string>();
    for (const row of orderRefs) blockedSet.add(row.sku);
    for (const row of approvalRefs) {
      if (row.sku) blockedSet.add(row.sku);
    }

    const deletable = skus.filter((sku) => !blockedSet.has(sku));
    const blockedSkus = skus.filter((sku) => blockedSet.has(sku));
    if (deletable.length === 0) {
      return { deletedSkus: [], blockedSkus };
    }

    const deletedRows = await tx
      .delete(products)
      .where(inArray(products.sku, deletable))
      .returning({ sku: products.sku });

    return {
      deletedSkus: deletedRows.map((row) => row.sku),
      blockedSkus,
    };
  });
}

export async function listProducts(db: Database): Promise<ProductRow[]> {
  return db.select().from(products).orderBy(asc(products.name));
}

export async function findProductBySku(db: Database, sku: string): Promise<ProductRow | null> {
  const rows = await db.select().from(products).where(eq(products.sku, sku)).limit(1);
  return rows[0] ?? null;
}

export async function upsertProduct(
  db: Database,
  input: UpsertProductInput
): Promise<UpsertProductResult> {
  const existing = await findProductBySku(db, input.sku);

  const [row] = await db
    .insert(products)
    .values({
      sku: input.sku,
      name: input.name,
      specs: input.specs,
      priceUsd: input.priceUsd,
      stockQty: input.stockQty ?? 0,
      deliveryNote: input.deliveryNote,
      imageUrl: input.imageUrl,
    })
    .onConflictDoUpdate({
      target: products.sku,
      set: {
        name: input.name,
        specs: input.specs,
        priceUsd: input.priceUsd,
        stockQty: input.stockQty ?? sql`${products.stockQty}`,
        deliveryNote: input.deliveryNote,
        imageUrl: input.imageUrl,
        updatedAt: new Date(),
      },
    })
    .returning();

  if (!row) {
    throw new Error(`Product upsert returned no row for SKU ${input.sku}.`);
  }

  return { product: row, created: existing === null };
}

export async function setProductStock(
  db: Database,
  sku: string,
  stockQty: number
): Promise<ProductRow | null> {
  const rows = await db
    .update(products)
    .set({ stockQty, updatedAt: new Date() })
    .where(eq(products.sku, sku))
    .returning();

  return rows[0] ?? null;
}

export async function adjustProductStock(
  db: Database,
  sku: string,
  delta: number
): Promise<AdjustProductStockResult> {
  return db.transaction(async (tx) => {
    const rows = await tx.select().from(products).where(eq(products.sku, sku)).for('update');
    const existing = rows[0];
    if (!existing) {
      return { status: 'not_found' };
    }

    const nextStockQty = existing.stockQty + delta;
    if (nextStockQty < 0) {
      return { status: 'insufficient_stock', available: existing.stockQty };
    }
    if (nextStockQty > MAX_STOCK_QTY) {
      return { status: 'stock_limit_exceeded' };
    }

    const [updated] = await tx
      .update(products)
      .set({ stockQty: nextStockQty, updatedAt: new Date() })
      .where(and(eq(products.sku, sku), eq(products.stockQty, existing.stockQty)))
      .returning();

    if (!updated) {
      throw new Error(`Concurrent stock update conflicted for SKU ${sku}.`);
    }

    return { status: 'updated', product: updated };
  });
}
