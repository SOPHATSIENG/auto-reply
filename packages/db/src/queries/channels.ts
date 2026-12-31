import type { Database } from '../client';
import { channelSettings } from '../schema';

export type ChannelRow = typeof channelSettings.$inferSelect;

export const CHANNEL_KEYS = ['Messenger', 'Instagram', 'Telegram'] as const;
export type ChannelKey = (typeof CHANNEL_KEYS)[number];

function channelOrder(channel: string): number {
  const index = CHANNEL_KEYS.findIndex((key) => key === channel);
  return index === -1 ? CHANNEL_KEYS.length : index;
}

export function sortChannelRows(rows: ChannelRow[]): ChannelRow[] {
  return [...rows].sort((a, b) => channelOrder(a.channel) - channelOrder(b.channel));
}

export async function listChannelSettings(db: Database): Promise<ChannelRow[]> {
  return sortChannelRows(await db.select().from(channelSettings));
}
