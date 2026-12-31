import { randomUUID } from 'node:crypto';
import {
  CHANNEL_KEYS,
  REPLY_TEMPLATE_KEYS,
  deleteSynonymById,
  getShopSettings,
  insertSynonym,
  listChannelSettings,
  listReplyTemplates,
  listSynonyms as listSynonymRows,
  updateConfiguration as updateConfigurationRow,
  updateShopSettings,
  upsertReplyTemplates,
  type ChannelKey,
  type ChannelRow,
  type Database,
  type ReplyTemplateRow,
  type ShopSettingsRow,
  type SynonymRow,
  type UpdateShopSettingsInput,
} from '@shop-bot/db';

export const NEW_SYNONYM_BOOST = 0.15;

export type TemplateKey = (typeof REPLY_TEMPLATE_KEYS)[number];

export interface ReplyTemplateDto {
  body_kh: string;
  body_en: string;
  updated_at: string;
}

export type ReplyTemplatesDto = Record<TemplateKey, ReplyTemplateDto>;

export interface ReplyTemplateUpdate {
  body_kh: string;
  body_en: string;
}

export type ReplyTemplatesUpdate = Record<TemplateKey, ReplyTemplateUpdate>;

export interface ShopSettingsDto {
  confidence_threshold: number;
  owner_telegram_id: string;
  phnom_penh_fee_usd: number;
  province_fee_usd: number;
  free_over_usd: number;
  updated_at: string;
}

export interface ShopSettingsUpdate {
  confidence_threshold?: number;
  owner_telegram_id?: string;
  phnom_penh_fee_usd?: number;
  province_fee_usd?: number;
  free_over_usd?: number;
}

export interface SynonymDto {
  id: string;
  label: string;
  phrases: string[];
  sku: string;
  boost: number;
}

export interface CreateSynonymInput {
  phrase: string;
  sku: string;
}

export interface ChannelSettingDto {
  channel: ChannelKey;
  name: string;
  webhook_path: string;
  description: string;
  is_enabled: boolean;
}

export interface ConfigurationSnapshotDto {
  templates: ReplyTemplatesDto;
  settings: ShopSettingsDto;
  channels: ChannelSettingDto[];
}

export interface ChannelEnabledUpdate {
  channel: ChannelKey;
  enabled: boolean;
}

export interface ConfigurationUpdate {
  templates?: ReplyTemplatesUpdate;
  settings?: ShopSettingsUpdate;
  channels?: ChannelEnabledUpdate[];
}

export type UpdateConfigurationResult =
  | { status: 'updated'; configuration: ConfigurationSnapshotDto }
  | { status: 'not_found'; resource: 'settings' | 'channels' };

export type UpdateSettingsResult =
  | { status: 'updated'; settings: ShopSettingsDto }
  | { status: 'not_found' };

export type CreateSynonymResult =
  | { status: 'created'; synonym: SynonymDto }
  | { status: 'product_not_found' };

export type DeleteSynonymResult =
  | { status: 'deleted'; synonym: SynonymDto }
  | { status: 'not_found' };

export interface ConfigurationService {
  getTemplates: () => Promise<ReplyTemplatesDto | null>;
  updateTemplates: (templates: ReplyTemplatesUpdate) => Promise<ReplyTemplatesDto>;
  getSettings: () => Promise<ShopSettingsDto | null>;
  updateSettings: (update: ShopSettingsUpdate) => Promise<UpdateSettingsResult>;
  getConfiguration: () => Promise<ConfigurationSnapshotDto | null>;
  updateConfiguration: (update: ConfigurationUpdate) => Promise<UpdateConfigurationResult>;
  listSynonyms: () => Promise<SynonymDto[]>;
  createSynonym: (input: CreateSynonymInput) => Promise<CreateSynonymResult>;
  deleteSynonym: (id: string) => Promise<DeleteSynonymResult>;
}

// Preserves the prototype's synonym entry parsing: split on "/" or ",", trim, lowercase;
// the trimmed raw input is kept as the display label.
export function parseSynonymPhrase(phrase: string): { label: string; phrases: string[] } {
  const label = phrase.trim();
  const phrases = label
    .split(/[/,]/)
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  return { label, phrases };
}

function toReplyTemplateDto(row: ReplyTemplateRow): ReplyTemplateDto {
  return {
    body_kh: row.bodyKh,
    body_en: row.bodyEn,
    updated_at: row.updatedAt.toISOString(),
  };
}

function toReplyTemplatesDto(rows: ReplyTemplateRow[]): ReplyTemplatesDto | null {
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const instock = byKey.get('instock');
  const oos = byKey.get('oos');
  const payment = byKey.get('payment');
  if (!instock || !oos || !payment) return null;
  return {
    instock: toReplyTemplateDto(instock),
    oos: toReplyTemplateDto(oos),
    payment: toReplyTemplateDto(payment),
  };
}

function toShopSettingsDto(row: ShopSettingsRow): ShopSettingsDto {
  return {
    confidence_threshold: Number(row.confidenceThreshold),
    owner_telegram_id: row.ownerTelegramId,
    phnom_penh_fee_usd: Number(row.phnomPenhFeeUsd),
    province_fee_usd: Number(row.provinceFeeUsd),
    free_over_usd: Number(row.freeOverUsd),
    updated_at: row.updatedAt.toISOString(),
  };
}

function toSynonymDto(row: SynonymRow): SynonymDto {
  return {
    id: row.id,
    label: row.label,
    phrases: row.phrases,
    sku: row.sku,
    boost: Number(row.boost),
  };
}

function toChannelKey(value: string): ChannelKey {
  const key = CHANNEL_KEYS.find((candidate) => candidate === value);
  if (!key) {
    throw new Error(`Unsupported channel setting: ${value}.`);
  }
  return key;
}

function toChannelSettingDto(row: ChannelRow): ChannelSettingDto {
  return {
    channel: toChannelKey(row.channel),
    name: row.name,
    webhook_path: row.webhookPath,
    description: row.description,
    is_enabled: row.isEnabled,
  };
}

function toTemplatesUpdateInput(
  templates: ReplyTemplatesUpdate
): { key: TemplateKey; bodyKh: string; bodyEn: string }[] {
  return REPLY_TEMPLATE_KEYS.map((key) => ({
    key,
    bodyKh: templates[key].body_kh,
    bodyEn: templates[key].body_en,
  }));
}

function toSettingsInput(update: ShopSettingsUpdate): UpdateShopSettingsInput {
  const input: UpdateShopSettingsInput = {};
  if (update.confidence_threshold !== undefined) {
    input.confidenceThreshold = update.confidence_threshold.toFixed(2);
  }
  if (update.owner_telegram_id !== undefined) {
    input.ownerTelegramId = update.owner_telegram_id;
  }
  if (update.phnom_penh_fee_usd !== undefined) {
    input.phnomPenhFeeUsd = update.phnom_penh_fee_usd.toFixed(2);
  }
  if (update.province_fee_usd !== undefined) {
    input.provinceFeeUsd = update.province_fee_usd.toFixed(2);
  }
  if (update.free_over_usd !== undefined) {
    input.freeOverUsd = update.free_over_usd.toFixed(2);
  }
  return input;
}

export function createConfigurationService(db: Database): ConfigurationService {
  return {
    async getTemplates() {
      return toReplyTemplatesDto(await listReplyTemplates(db));
    },
    async updateTemplates(templates) {
      const rows = await upsertReplyTemplates(db, toTemplatesUpdateInput(templates));
      const result = toReplyTemplatesDto(rows);
      if (!result) {
        throw new Error('Reply template update returned incomplete rows.');
      }
      return result;
    },
    async getSettings() {
      const row = await getShopSettings(db);
      return row ? toShopSettingsDto(row) : null;
    },
    async updateSettings(update) {
      const row = await updateShopSettings(db, toSettingsInput(update));
      return row ? { status: 'updated', settings: toShopSettingsDto(row) } : { status: 'not_found' };
    },
    async getConfiguration() {
      const [templateRows, settingsRow, channelRows] = await Promise.all([
        listReplyTemplates(db),
        getShopSettings(db),
        listChannelSettings(db),
      ]);
      const templates = toReplyTemplatesDto(templateRows);
      if (!templates || !settingsRow) return null;
      return {
        templates,
        settings: toShopSettingsDto(settingsRow),
        channels: channelRows.map(toChannelSettingDto),
      };
    },
    async updateConfiguration(update) {
      const result = await updateConfigurationRow(db, {
        templates: update.templates ? toTemplatesUpdateInput(update.templates) : undefined,
        settings: update.settings ? toSettingsInput(update.settings) : undefined,
        channels: update.channels?.map((item) => ({
          channel: item.channel,
          isEnabled: item.enabled,
        })),
      });
      if (result.status === 'not_found') {
        return result;
      }
      const templates = toReplyTemplatesDto(result.templates);
      if (!templates) {
        throw new Error('Configuration update returned incomplete reply templates.');
      }
      return {
        status: 'updated',
        configuration: {
          templates,
          settings: toShopSettingsDto(result.settings),
          channels: result.channels.map(toChannelSettingDto),
        },
      };
    },
    async listSynonyms() {
      return (await listSynonymRows(db)).map(toSynonymDto);
    },
    async createSynonym(input) {
      const { label, phrases } = parseSynonymPhrase(input.phrase);
      const result = await insertSynonym(db, {
        id: `syn-${randomUUID()}`,
        label,
        phrases,
        sku: input.sku.trim().toUpperCase(),
        boost: NEW_SYNONYM_BOOST.toFixed(2),
        createdAt: new Date(),
      });
      return result.status === 'created'
        ? { status: 'created', synonym: toSynonymDto(result.synonym) }
        : result;
    },
    async deleteSynonym(id) {
      const row = await deleteSynonymById(db, id);
      return row ? { status: 'deleted', synonym: toSynonymDto(row) } : { status: 'not_found' };
    },
  };
}
