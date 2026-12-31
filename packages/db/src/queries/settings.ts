import { eq } from 'drizzle-orm';
import type { Database } from '../client';
import { shopSettings } from '../schema';

export type ShopSettingsRow = typeof shopSettings.$inferSelect;

export const DEFAULT_SHOP_SETTINGS_ID = 'default';

export interface UpdateShopSettingsInput {
  confidenceThreshold?: string;
  ownerTelegramId?: string;
  phnomPenhFeeUsd?: string;
  provinceFeeUsd?: string;
  freeOverUsd?: string;
}

export async function getShopSettings(db: Database): Promise<ShopSettingsRow | null> {
  const rows = await db
    .select()
    .from(shopSettings)
    .where(eq(shopSettings.id, DEFAULT_SHOP_SETTINGS_ID))
    .limit(1);
  return rows[0] ?? null;
}

export async function updateShopSettings(
  db: Database,
  input: UpdateShopSettingsInput
): Promise<ShopSettingsRow | null> {
  const [row] = await db
    .update(shopSettings)
    .set({
      ...(input.confidenceThreshold === undefined
        ? {}
        : { confidenceThreshold: input.confidenceThreshold }),
      ...(input.ownerTelegramId === undefined ? {} : { ownerTelegramId: input.ownerTelegramId }),
      ...(input.phnomPenhFeeUsd === undefined ? {} : { phnomPenhFeeUsd: input.phnomPenhFeeUsd }),
      ...(input.provinceFeeUsd === undefined ? {} : { provinceFeeUsd: input.provinceFeeUsd }),
      ...(input.freeOverUsd === undefined ? {} : { freeOverUsd: input.freeOverUsd }),
      updatedAt: new Date(),
    })
    .where(eq(shopSettings.id, DEFAULT_SHOP_SETTINGS_ID))
    .returning();
  return row ?? null;
}
