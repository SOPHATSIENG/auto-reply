import {
  MAX_STOCK_QTY,
  adjustProductStock,
  deleteProductsBySkus,
  findProductBySku,
  listProducts as listProductRows,
  setProductStock,
  upsertProduct as upsertProductRow,
  type Database,
  type ProductRow,
} from '@shop-bot/db';

export { MAX_STOCK_QTY };

export interface CatalogProduct {
  sku: string;
  name: string;
  specs: string;
  price_usd: number;
  stock_qty: number;
  delivery_note: string;
  image_url: string | null;
}

export interface UpsertProductInput {
  sku: string;
  name: string;
  specs: string;
  price_usd: number;
  stock_qty?: number;
  delivery_note: string;
  image_url: string | null;
}

export interface UpsertProductResult {
  product: CatalogProduct;
  created: boolean;
}

export type StockUpdateInput =
  | { mode: 'set'; stock_qty: number }
  | { mode: 'adjust'; delta: number };

export type StockUpdateResult =
  | { status: 'updated'; product: CatalogProduct }
  | { status: 'not_found' }
  | { status: 'insufficient_stock'; available: number }
  | { status: 'stock_limit_exceeded'; max: number };

export interface DeleteProductsResult {
  deleted_skus: string[];
  blocked_skus: string[];
}

export interface CatalogService {
  listProducts: () => Promise<CatalogProduct[]>;
  getProductBySku: (sku: string) => Promise<CatalogProduct | null>;
  upsertProduct: (input: UpsertProductInput) => Promise<UpsertProductResult>;
  updateStock: (sku: string, update: StockUpdateInput) => Promise<StockUpdateResult>;
  deleteProducts: (skus: string[]) => Promise<DeleteProductsResult>;
}

export function toCatalogProduct(row: ProductRow): CatalogProduct {
  return {
    sku: row.sku,
    name: row.name,
    specs: row.specs,
    price_usd: Number(row.priceUsd),
    stock_qty: row.stockQty,
    delivery_note: row.deliveryNote,
    image_url: row.imageUrl,
  };
}

export function createCatalogService(db: Database): CatalogService {
  return {
    async listProducts() {
      const rows = await listProductRows(db);
      return rows.map(toCatalogProduct);
    },
    async getProductBySku(sku) {
      const row = await findProductBySku(db, sku);
      return row ? toCatalogProduct(row) : null;
    },
    async upsertProduct(input) {
      const result = await upsertProductRow(db, {
        sku: input.sku,
        name: input.name,
        specs: input.specs,
        priceUsd: input.price_usd.toFixed(2),
        stockQty: input.stock_qty,
        deliveryNote: input.delivery_note,
        imageUrl: input.image_url,
      });
      return { product: toCatalogProduct(result.product), created: result.created };
    },
    async updateStock(sku, update) {
      if (update.mode === 'set') {
        const row = await setProductStock(db, sku, update.stock_qty);
        return row ? { status: 'updated', product: toCatalogProduct(row) } : { status: 'not_found' };
      }

      const result = await adjustProductStock(db, sku, update.delta);
      if (result.status === 'updated') {
        return { status: 'updated', product: toCatalogProduct(result.product) };
      }
      if (result.status === 'stock_limit_exceeded') {
        return { status: 'stock_limit_exceeded', max: MAX_STOCK_QTY };
      }
      return result;
    },
    async deleteProducts(skus) {
      const result = await deleteProductsBySkus(db, skus);
      return { deleted_skus: result.deletedSkus, blocked_skus: result.blockedSkus };
    },
  };
}
