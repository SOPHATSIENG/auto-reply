import { desc, eq } from 'drizzle-orm';
import type { Database } from '../client';
import { orders, products } from '../schema';
import type { ProductRow } from './products';

export type OrderRow = typeof orders.$inferSelect;

export async function listOrders(db: Database): Promise<OrderRow[]> {
  return db.select().from(orders).orderBy(desc(orders.createdAt), desc(orders.id));
}

export async function findOrderById(db: Database, id: string): Promise<OrderRow | null> {
  const rows = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  return rows[0] ?? null;
}

export type ConfirmOrderResult =
  | { status: 'confirmed'; order: OrderRow; product: ProductRow | null }
  | { status: 'unchanged'; order: OrderRow; product: ProductRow | null }
  | { status: 'not_found' }
  | { status: 'already_dispatched' };

export type DispatchOrderResult =
  | { status: 'dispatched'; order: OrderRow; product: ProductRow | null; deducted: boolean }
  | { status: 'unchanged'; order: OrderRow; product: ProductRow | null }
  | { status: 'not_found' };

// Payment confirmation deducts stock at most once (clamped at zero) and is idempotent for orders
// already marked paid. Dispatched orders are terminal, so confirming them is a conflict.
export async function confirmOrderPayment(
  db: Database,
  orderId: string
): Promise<ConfirmOrderResult> {
  return db.transaction(async (tx) => {
    const lockedRows = await tx.select().from(orders).where(eq(orders.id, orderId)).for('update');
    const order = lockedRows[0];
    if (!order) return { status: 'not_found' };
    if (order.status === 'dispatched') return { status: 'already_dispatched' };
    if (order.status === 'paid') {
      const productRows = await tx
        .select()
        .from(products)
        .where(eq(products.sku, order.sku))
        .limit(1);
      return { status: 'unchanged', order, product: productRows[0] ?? null };
    }

    const now = new Date();
    let product: ProductRow | null = null;
    if (!order.stockDeducted) {
      const lockedProducts = await tx
        .select()
        .from(products)
        .where(eq(products.sku, order.sku))
        .for('update');
      const existingProduct = lockedProducts[0];
      if (existingProduct) {
        const nextQty = Math.max(0, existingProduct.stockQty - order.quantity);
        const [updatedProduct] = await tx
          .update(products)
          .set({ stockQty: nextQty, updatedAt: now })
          .where(eq(products.sku, order.sku))
          .returning();
        product = updatedProduct ?? null;
      }
    }

    const [updatedOrder] = await tx
      .update(orders)
      .set({ status: 'paid', stockDeducted: true, updatedAt: now })
      .where(eq(orders.id, order.id))
      .returning();
    if (!updatedOrder) {
      throw new Error(`Order ${order.id} disappeared during payment confirmation.`);
    }

    if (!product) {
      const productRows = await tx
        .select()
        .from(products)
        .where(eq(products.sku, order.sku))
        .limit(1);
      product = productRows[0] ?? null;
    }

    return { status: 'confirmed', order: updatedOrder, product };
  });
}

export async function dispatchOrderRecord(
  db: Database,
  orderId: string
): Promise<DispatchOrderResult> {
  return db.transaction(async (tx) => {
    const lockedRows = await tx.select().from(orders).where(eq(orders.id, orderId)).for('update');
    const order = lockedRows[0];
    if (!order) return { status: 'not_found' };
    if (order.status === 'dispatched') {
      const productRows = await tx
        .select()
        .from(products)
        .where(eq(products.sku, order.sku))
        .limit(1);
      return { status: 'unchanged', order, product: productRows[0] ?? null };
    }

    const now = new Date();
    let product: ProductRow | null = null;
    let deducted = false;
    if (!order.stockDeducted) {
      const lockedProducts = await tx
        .select()
        .from(products)
        .where(eq(products.sku, order.sku))
        .for('update');
      const existingProduct = lockedProducts[0];
      if (existingProduct) {
        const nextQty = Math.max(0, existingProduct.stockQty - order.quantity);
        const [updatedProduct] = await tx
          .update(products)
          .set({ stockQty: nextQty, updatedAt: now })
          .where(eq(products.sku, order.sku))
          .returning();
        product = updatedProduct ?? null;
        deducted = true;
      }
    }

    const [updatedOrder] = await tx
      .update(orders)
      .set({ status: 'dispatched', stockDeducted: true, updatedAt: now })
      .where(eq(orders.id, order.id))
      .returning();
    if (!updatedOrder) {
      throw new Error(`Order ${order.id} disappeared during dispatch.`);
    }

    if (!product) {
      const productRows = await tx
        .select()
        .from(products)
        .where(eq(products.sku, order.sku))
        .limit(1);
      product = productRows[0] ?? null;
    }

    return { status: 'dispatched', order: updatedOrder, product, deducted };
  });
}
