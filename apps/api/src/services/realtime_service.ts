import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import type { ApprovalTicketDto, ConversationThreadDto } from './workflow_service';

export const REALTIME_EVENTS = {
  threadUpdated: 'inbox:thread_updated',
  threadDeleted: 'inbox:thread_deleted',
  approvalUpdated: 'inbox:approval_updated',
} as const;

export interface RealtimeEmitter {
  emitThreadUpdated(thread: ConversationThreadDto): void;
  emitThreadDeleted(threadId: string): void;
  emitApprovalUpdated(approval: ApprovalTicketDto): void;
}

export const NOOP_REALTIME_EMITTER: RealtimeEmitter = {
  emitThreadUpdated: () => {},
  emitThreadDeleted: () => {},
  emitApprovalUpdated: () => {},
};

export interface RealtimeServerOptions {
  httpServer: HttpServer;
  webOrigin: string;
  isDevelopment: boolean;
}

const LOCAL_DEV_ORIGIN_PATTERN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

function normalizeOrigin(origin: string): string {
  return origin.replace(/\/+$/, '');
}

function isAllowedOrigin(
  origin: string | undefined,
  allowedOrigin: string,
  isDevelopment: boolean
): boolean {
  if (!origin) return true;
  const cleanOrigin = normalizeOrigin(origin);
  if (cleanOrigin === allowedOrigin) return true;
  return isDevelopment && LOCAL_DEV_ORIGIN_PATTERN.test(cleanOrigin);
}

export function createRealtimeServer({
  httpServer,
  webOrigin,
  isDevelopment,
}: RealtimeServerOptions): {
  io: SocketIOServer;
  emitter: RealtimeEmitter;
  close: () => Promise<void>;
} {
  const allowedOrigin = normalizeOrigin(webOrigin);
  const io = new SocketIOServer(httpServer, {
    transports: ['websocket', 'polling'],
    cors: {
      origin: (origin, callback) => {
        if (isAllowedOrigin(origin, allowedOrigin, isDevelopment)) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin not allowed by realtime CORS policy'));
      },
      methods: ['GET', 'POST'],
    },
  });

  const emitter: RealtimeEmitter = {
    emitThreadUpdated(thread) {
      io.emit(REALTIME_EVENTS.threadUpdated, { thread });
    },
    emitThreadDeleted(threadId) {
      io.emit(REALTIME_EVENTS.threadDeleted, { thread_id: threadId });
    },
    emitApprovalUpdated(approval) {
      io.emit(REALTIME_EVENTS.approvalUpdated, { approval });
    },
  };

  return {
    io,
    emitter,
    close: () =>
      new Promise<void>((resolve) => {
        void io.close(() => resolve());
      }),
  };
}
