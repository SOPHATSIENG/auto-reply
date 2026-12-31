export type Channel = 'Messenger' | 'Instagram' | 'Telegram';

export type PageId =
  | 'landing'
  | 'dashboard'
  | 'approvals'
  | 'inbox'
  | 'catalog'
  | 'orders'
  | 'templates'
  | 'channels'
  | 'workflow';

export type PublicPageId =
  | 'home'
  | 'features'
  | 'how-it-works'
  | 'channels'
  | 'workflow';

export interface Product {
  sku: string;
  name: string;
  specs: string;
  price: number;
  qty: number;
  deliveryNote: string;
  image?: string;
}

export type ApprovalStatus = 'pending' | 'approved' | 'oos';

export interface ApprovalTicket {
  id: string;
  customer: string;
  channel: Channel;
  badgeText: string;
  confidence: number;
  customerSummary: string;
  customerMessage: string;
  matchedSku: string;
  matchedLabel: string;
  matchedPrice: number;
  stockQty: number;
  draftReply: string;
  status: ApprovalStatus;
  timeAgo: string;
  isKhmer?: boolean;
  resolvedNote?: string;
}

export interface ChatMessage {
  id: string;
  sender: 'customer' | 'bot' | 'owner';
  text: string;
  timestamp: string;
  isVoice?: boolean;
  voiceDuration?: string;
  isPhoto?: boolean;
  skuCard?: {
    sku: string;
    name: string;
    price: number;
    qty: number;
    image?: string;
  };
  pipelineTag?: string;
}

export interface PipelineTraceStep {
  step: string;
  detail: string;
  tone: 'warning' | 'primary' | 'success' | 'info';
}

export interface ConversationThread {
  id: string;
  threadId: string;
  customer: string;
  channel: Channel;
  inputType: string;
  summary: string;
  matchedSku: string;
  matchedDisplay: string;
  confidence: number;
  status: 'Auto-Replied' | 'Pending Owner' | 'Owner Replied';
  messages: ChatMessage[];
  trace: PipelineTraceStep[];
}

export type OrderStatus = 'pending' | 'paid' | 'dispatched';

export interface OrderRecord {
  id: string;
  customer: string;
  channel: Channel;
  phone: string;
  address: string;
  sku: string;
  product: string;
  qty: number;
  stockBefore: number;
  deliveryFee: number;
  deliveryLabel: string;
  total: number;
  bank: string;
  reference: string;
  ocrConfidence: number;
  status: OrderStatus;
  stockDeducted: boolean;
}

export type TemplateKey = 'instock' | 'oos' | 'payment';

export interface ReplyTemplate {
  kh: string;
  en: string;
}

export interface DeliveryFees {
  phnomPenh: number;
  province: number;
  freeOver: number;
}

export interface SynonymRule {
  id: string;
  label: string;
  phrases: string[];
  sku: string;
  boost: number;
}

export interface ChannelSettings {
  confidenceThreshold: number;
  ownerTelegramId: string;
  channels: Record<
    Channel,
    {
      name: string;
      webhook: string;
      description: string;
      enabled: boolean;
    }
  >;
}

export interface ShopBotState {
  products: Product[];
  approvals: ApprovalTicket[];
  threads: ConversationThread[];
  orders: OrderRecord[];
  templates: Record<TemplateKey, ReplyTemplate>;
  deliveryFees: DeliveryFees;
  synonyms: SynonymRule[];
  settings: ChannelSettings;
  messagesTodayBase: number;
  autoRepliedBase: number;
}
