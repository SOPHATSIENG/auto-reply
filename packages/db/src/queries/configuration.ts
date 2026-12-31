import { asc, eq, inArray } from 'drizzle-orm';
import type { Database } from '../client';
import { channelSettings, replyTemplates, shopSettings } from '../schema';
import { sortChannelRows, type ChannelRow } from './channels';
import {
  DEFAULT_SHOP_SETTINGS_ID,
  type ShopSettingsRow,
  type UpdateShopSettingsInput,
} from './settings';
import type { ReplyTemplateRow, UpsertReplyTemplateInput } from './templates';

export interface ChannelEnabledUpdate {
  channel: string;
  isEnabled: boolean;
}

export interface UpdateConfigurationInput {
  templates?: UpsertReplyTemplateInput[];
  settings?: UpdateShopSettingsInput;
  channels?: ChannelEnabledUpdate[];
}

export type UpdateConfigurationResult =
  | {
      status: 'updated';
      templates: ReplyTemplateRow[];
      settings: ShopSettingsRow;
      channels: ChannelRow[];
    }
  | { status: 'not_found'; resource: 'settings' | 'channels' };

type SettingsUpdateSet = Partial<typeof shopSettings.$inferInsert>;

function buildSettingsSet(input: UpdateShopSettingsInput, now: Date): SettingsUpdateSet {
  const set: SettingsUpdateSet = { updatedAt: now };
  if (input.confidenceThreshold !== undefined) set.confidenceThreshold = input.confidenceThreshold;
  if (input.ownerTelegramId !== undefined) set.ownerTelegramId = input.ownerTelegramId;
  if (input.phnomPenhFeeUsd !== undefined) set.phnomPenhFeeUsd = input.phnomPenhFeeUsd;
  if (input.provinceFeeUsd !== undefined) set.provinceFeeUsd = input.provinceFeeUsd;
  if (input.freeOverUsd !== undefined) set.freeOverUsd = input.freeOverUsd;
  return set;
}

// One transaction spans templates, shop settings, and channel switches so a multi-resource
// save from the console either commits every section or leaves all previous values intact.
export async function updateConfiguration(
  db: Database,
  input: UpdateConfigurationInput
): Promise<UpdateConfigurationResult> {
  return db.transaction(async (tx) => {
    const existingSettingsRows = await tx
      .select()
      .from(shopSettings)
      .where(eq(shopSettings.id, DEFAULT_SHOP_SETTINGS_ID))
      .limit(1);
    const existingSettings = existingSettingsRows[0];
    if (!existingSettings) {
      return { status: 'not_found', resource: 'settings' };
    }

    if (input.channels && input.channels.length > 0) {
      const requestedChannels = [...new Set(input.channels.map((item) => item.channel))];
      const existingChannels = await tx
        .select({ channel: channelSettings.channel })
        .from(channelSettings)
        .where(inArray(channelSettings.channel, requestedChannels));
      if (existingChannels.length !== requestedChannels.length) {
        return { status: 'not_found', resource: 'channels' };
      }
    }

    const now = new Date();

    if (input.templates && input.templates.length > 0) {
      for (const template of input.templates) {
        await tx
          .insert(replyTemplates)
          .values({
            key: template.key,
            bodyKh: template.bodyKh,
            bodyEn: template.bodyEn,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: replyTemplates.key,
            set: { bodyKh: template.bodyKh, bodyEn: template.bodyEn, updatedAt: now },
          });
      }
    }

    let settingsRow = existingSettings;
    if (input.settings) {
      const [updatedSettings] = await tx
        .update(shopSettings)
        .set(buildSettingsSet(input.settings, now))
        .where(eq(shopSettings.id, DEFAULT_SHOP_SETTINGS_ID))
        .returning();
      if (!updatedSettings) {
        throw new Error('Shop settings update returned no row.');
      }
      settingsRow = updatedSettings;
    }

    if (input.channels && input.channels.length > 0) {
      for (const channel of input.channels) {
        const [updatedChannel] = await tx
          .update(channelSettings)
          .set({ isEnabled: channel.isEnabled })
          .where(eq(channelSettings.channel, channel.channel))
          .returning();
        if (!updatedChannel) {
          throw new Error(`Channel update returned no row for ${channel.channel}.`);
        }
      }
    }

    const templateRows = await tx.select().from(replyTemplates).orderBy(asc(replyTemplates.key));
    const channelRows = await tx.select().from(channelSettings);
    return {
      status: 'updated',
      templates: templateRows,
      settings: settingsRow,
      channels: sortChannelRows(channelRows),
    };
  });
}
