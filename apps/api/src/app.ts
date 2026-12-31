import express, { type Express } from 'express';
import { createCorsMiddleware } from './middleware/cors';
import { errorHandler, notFoundHandler } from './middleware/error_handler';
import { createWriteAuthMiddleware } from './middleware/write_auth';
import { createApprovalRouter } from './routes/approval_routes';
import { createConfigurationRouter } from './routes/configuration_routes';
import { createHealthRouter } from './routes/health_routes';
import { createOrderRouter } from './routes/order_routes';
import { createProductRouter } from './routes/product_routes';
import { createSettingsRouter } from './routes/settings_routes';
import { createSynonymRouter } from './routes/synonym_routes';
import { createTemplateRouter } from './routes/template_routes';
import { createThreadRouter } from './routes/thread_routes';
import { createWebhookRouter, type TelegramWebhookConfig } from './routes/webhook_routes';
import { createWorkspaceRouter } from './routes/workspace_routes';
import type { CatalogService } from './services/catalog_service';
import type { ConfigurationService } from './services/configuration_service';
import { NOOP_REALTIME_EMITTER, type RealtimeEmitter } from './services/realtime_service';
import type { WorkflowService } from './services/workflow_service';

export interface AppDependencies {
  checkDatabase: () => Promise<void>;
  catalogService: CatalogService;
  configurationService: ConfigurationService;
  workflowService: WorkflowService;
  webOrigin: string;
  writeToken: string;
  telegram?: TelegramWebhookConfig;
  paymentQrImagePath?: string;
  realtime?: RealtimeEmitter;
}

export function createApp({
  checkDatabase,
  catalogService,
  configurationService,
  workflowService,
  webOrigin,
  writeToken,
  telegram = {},
  paymentQrImagePath,
  realtime = NOOP_REALTIME_EMITTER,
}: AppDependencies): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(createCorsMiddleware(webOrigin));
  app.use(createWriteAuthMiddleware(writeToken));
  const defaultJson = express.json({ limit: '1mb' });
  const approvalsJson = express.json({ limit: '8mb' });
  app.use((req, res, next) =>
    req.path.startsWith('/approvals/') ? approvalsJson(req, res, next) : defaultJson(req, res, next)
  );
  app.use('/health', createHealthRouter(checkDatabase));
  app.use('/products', createProductRouter(catalogService));
  app.use('/configuration', createConfigurationRouter(configurationService));
  app.use('/templates', createTemplateRouter(configurationService));
  app.use('/settings', createSettingsRouter(configurationService));
  app.use('/synonyms', createSynonymRouter(configurationService));
  app.use('/workspace', createWorkspaceRouter(workflowService));
  app.use(
    '/threads',
    createThreadRouter(workflowService, {
      ...(telegram.botToken ? { telegramBotToken: telegram.botToken } : {}),
      realtime,
    })
  );
  app.use(
    '/approvals',
    createApprovalRouter(workflowService, {
      ...(telegram.botToken ? { telegramBotToken: telegram.botToken } : {}),
      ...(paymentQrImagePath ? { paymentQrImagePath } : {}),
      realtime,
    })
  );
  app.use('/orders', createOrderRouter(workflowService));
  app.use('/webhooks', createWebhookRouter(workflowService, telegram, realtime));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
