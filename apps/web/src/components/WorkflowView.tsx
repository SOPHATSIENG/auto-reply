import { useState } from 'react';
import {
  ArrowRight,
  Database,
  Headphones,
  MessageSquare,
  Mic,
  Send,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { PageId } from '../types';
import { useShopBot } from '../context/ShopBotContext';

interface WorkflowViewProps {
  onOpenWebhookModal: () => void;
  onNavigate: (page: PageId) => void;
}

interface NodeDef {
  id: string;
  step: string;
  code: string;
  title: string;
  tone: 'info' | 'warning' | 'primary' | 'success';
  icon: typeof MessageSquare;
  summary: string;
  targetPage: PageId;
  targetLabel: string;
  configNote: string;
}

export function WorkflowView({ onOpenWebhookModal, onNavigate }: WorkflowViewProps) {
  const { state, pendingCount } = useShopBot();
  const threshold = state.settings.confidenceThreshold.toFixed(2);

  const nodes: NodeDef[] = [
    {
      id: 'message-in',
      step: 'Step 1',
      code: 'message.in',
      title: 'Webhook Ingest & Dedup',
      tone: 'info',
      icon: MessageSquare,
      summary:
        'Normalizes Messenger, Instagram DM, and Telegram payloads and deduplicates by messageId so customers never receive double replies.',
      targetPage: 'channels',
      targetLabel: 'Open Channels Settings',
      configNote: '3 webhooks active · /webhooks/{messenger,instagram,telegram}',
    },
    {
      id: 'multimodal',
      step: 'Step 2',
      code: 'voice.decode · photo.scan',
      title: 'Voice & Photo AI Worker',
      tone: 'warning',
      icon: Mic,
      summary:
        'Transcribes Khmer or English voice notes with faster-whisper and runs visual embeddings on product photos or ABA/KHQR slips.',
      targetPage: 'templates',
      targetLabel: 'Tune AI Synonyms',
      configNote: `${state.synonyms.length} active Khmer/English synonym rules`,
    },
    {
      id: 'shop-match',
      step: 'Step 3',
      code: 'shop.match',
      title: 'Live Catalog Lookup',
      tone: 'primary',
      icon: Database,
      summary:
        'Queries PostgreSQL products table by SKU, specs, and synonym boosts to fetch stock_qty, USD price, and delivery notes.',
      targetPage: 'catalog',
      targetLabel: 'Manage Catalog & Stock',
      configNote: `${state.products.length} SKUs synced in catalog`,
    },
    {
      id: 'check-sure',
      step: 'Step 4',
      code: 'check.sure',
      title: 'Confidence & Stock Gate',
      tone: 'success',
      icon: ShieldCheck,
      summary: `Compares match score against the ${threshold} gate and confirms stock_qty > 1 before allowing automatic customer reply.`,
      targetPage: 'channels',
      targetLabel: 'Adjust Threshold',
      configNote: `Current gate: score >= ${threshold} AND stock_qty > 1`,
    },
    {
      id: 'ask-owner',
      step: 'Step 5',
      code: 'ask.owner',
      title: 'Telegram Owner Approval',
      tone: 'warning',
      icon: Headphones,
      summary: `Escalates low-confidence or low-stock queries to ${state.settings.ownerTelegramId} with inline Approve & Send, Edit Reply, and Out of Stock buttons.`,
      targetPage: 'approvals',
      targetLabel: 'Open Approval Queue',
      configNote: `${pendingCount} pending ticket(s) waiting for review`,
    },
    {
      id: 'reply-send',
      step: 'Step 6',
      code: 'reply.write -> send',
      title: 'Bilingual Reply Dispatch',
      tone: 'info',
      icon: Send,
      summary:
        'Interpolates Khmer or English templates with price, stock count, and delivery fees, then sends back to the original channel with product photo.',
      targetPage: 'inbox',
      targetLabel: 'Inspect Live Inbox',
      configNote: `Delivery fee: $${state.deliveryFees.phnomPenh.toFixed(2)} PP / $${state.deliveryFees.province.toFixed(2)} Province`,
    },
  ];

  const [selectedNodeId, setSelectedNodeId] = useState(nodes[0].id);
  const selectedNode = nodes.find((n) => n.id === selectedNodeId) ?? nodes[0];

  const toneText = (tone: NodeDef['tone']) => {
    if (tone === 'success') return 'text-success';
    if (tone === 'warning') return 'text-warning';
    if (tone === 'primary') return 'text-dark-primary';
    return 'text-info';
  };

  const toneBorder = (tone: NodeDef['tone'], active: boolean) => {
    if (!active) return 'border-dark-outline-variant hover:border-dark-primary';
    if (tone === 'success') return 'border-success';
    if (tone === 'warning') return 'border-warning';
    if (tone === 'primary') return 'border-dark-primary';
    return 'border-info';
  };

  return (
    <div className="flex-1 flex flex-col min-w-0">
      <header className="sticky top-0 z-20 border-b border-dark-outline-variant bg-dark-surface-container-low px-gutter-xl py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-col">
          <h1 className="font-headline text-headline-md text-dark-on-surface">
            Workflow Studio (6-Step Pipeline)
          </h1>
          <p className="font-body text-body-sm text-dark-on-surface-variant">
            Click any pipeline stage to inspect live routing rules and jump to its configuration.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenWebhookModal}
          className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer"
        >
          <Zap className="w-4 h-4" />
          <span>Run Test Message</span>
        </button>
      </header>

      <main className="p-gutter-xl flex flex-col gap-gutter-xl">
        {/* Interactive 6-Node Pipeline Grid */}
        <section
          aria-label="Pipeline stages"
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-md"
        >
          {nodes.map((node) => {
            const Icon = node.icon;
            const active = node.id === selectedNode.id;
            return (
              <button
                key={node.id}
                type="button"
                onClick={() => setSelectedNodeId(node.id)}
                className={`text-left rounded-md bg-dark-surface-container border p-gutter-lg flex flex-col gap-gutter-sm transition-colors duration-150 cursor-pointer ${toneBorder(
                  node.tone,
                  active
                )} ${active ? 'bg-dark-surface-container-high' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-mono text-mono-sm text-dark-on-surface-variant">
                    <Icon className={`w-4 h-4 ${toneText(node.tone)}`} />
                    <span>{node.step}</span>
                  </span>
                  <span className={`font-mono text-mono-sm ${toneText(node.tone)}`}>
                    {node.code}
                  </span>
                </div>
                <h2 className="font-headline text-title-md text-dark-on-surface">{node.title}</h2>
                <p className="font-body text-body-sm text-dark-on-surface-variant">
                  {node.summary}
                </p>
              </button>
            );
          })}
        </section>

        {/* Active Node Inspector */}
        <section className="rounded-md bg-dark-surface-container border border-dark-outline-variant p-gutter-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs max-w-2xl">
            <span className={`font-mono text-mono-sm ${toneText(selectedNode.tone)}`}>
              {selectedNode.step} · {selectedNode.code}
            </span>
            <h2 className="font-headline text-headline-md text-dark-on-surface">
              {selectedNode.title}
            </h2>
            <p className="font-body text-body-md text-dark-on-surface-variant">
              {selectedNode.summary}
            </p>
            <span className="font-mono text-mono-sm text-dark-on-surface pt-gutter-xs">
              {selectedNode.configNote}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onNavigate(selectedNode.targetPage)}
            className="inline-flex items-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded bg-dark-primary-container text-dark-on-primary-container font-label text-label-lg hover:opacity-90 transition-opacity shrink-0 whitespace-nowrap cursor-pointer"
          >
            <span>{selectedNode.targetLabel}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </section>
      </main>
    </div>
  );
}
