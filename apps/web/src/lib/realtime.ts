'use client';

import { io, type Socket } from 'socket.io-client';

export const REALTIME_EVENTS = {
  threadUpdated: 'inbox:thread_updated',
  threadDeleted: 'inbox:thread_deleted',
  approvalUpdated: 'inbox:approval_updated',
} as const;

function resolveRealtimeUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (configured) return configured;
  if (typeof window !== 'undefined') {
    return `${window.location.protocol}//${window.location.hostname}:4141`;
  }
  return 'http://localhost:4141';
}

export function createInboxSocket(): Socket {
  return io(resolveRealtimeUrl(), {
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 5000,
    timeout: 10000,
  });
}
