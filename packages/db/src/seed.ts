import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDbClient } from './client';
import {
  approvalTickets,
  channelSettings,
  messages,
  orders,
  products,
  replyTemplates,
  shopSettings,
  synonyms,
  threads,
} from './schema';

const envPath = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required. Copy .env.example to .env and set local values.');
}

const demoProducts: (typeof products.$inferInsert)[] = [
  {
    sku: 'MX-MASTER-3',
    name: 'Logitech MX Master 3 Mouse',
    specs: 'Wireless · Ergonomic · 4000 DPI',
    priceUsd: '109.00',
    stockQty: 4,
    deliveryNote: 'Same-day Phnom Penh (Free)',
    imageUrl: '/assets/images/mx_master_3_mouse_1798100906970.jpg',
  },
  {
    sku: 'DESK-140-PRO',
    name: 'Standing Desk 140cm',
    specs: 'Dual motor · Matte Walnut',
    priceUsd: '380.00',
    stockQty: 7,
    deliveryNote: 'Free delivery + assembly',
    imageUrl: '/assets/images/standing_desk_walnut_1798100907463.jpg',
  },
  {
    sku: 'SONY-XM5-SLV',
    name: 'Sony WH-1000XM5 (Silver)',
    specs: 'ANC · 30h battery · USB-C',
    priceUsd: '329.00',
    stockQty: 1,
    deliveryNote: 'Same-day Phnom Penh',
    imageUrl: '/assets/images/sony_xm5_silver_1798100907129.jpg',
  },
  {
    sku: 'EDIFIER-S880',
    name: 'Edifier S880DB Bookshelf',
    specs: 'Hi-Res · Bluetooth · 88W RMS',
    priceUsd: '249.00',
    stockQty: 3,
    deliveryNote: 'Next-day province shipping',
    imageUrl: '/assets/images/edifier_s880db_speakers_1798100907404.jpg',
  },
  {
    sku: 'KEYCHRON-K2',
    name: 'Keychron K2 Pro (Brown)',
    specs: '75% Wireless · Hot-swap · QMK/VIA',
    priceUsd: '99.00',
    stockQty: 1,
    deliveryNote: 'Same-day Phnom Penh',
    imageUrl: '/assets/images/keychron_k2_pro_1798100908432.jpg',
  },
  {
    sku: 'CABLE-TRAY-BLK',
    name: 'Under-Desk Cable Tray',
    specs: 'Steel · Matte Black · 60cm',
    priceUsd: '19.00',
    stockQty: 0,
    deliveryNote: 'Restocking Friday',
    imageUrl: null,
  },
  // Reconciles the two SKUs referenced by demo orders but absent from the web mock catalog.
  {
    sku: 'STAND-ALU-01',
    name: 'Aluminum Laptop Stand',
    specs: 'Aluminum · Adjustable · Foldable',
    priceUsd: '28.00',
    stockQty: 12,
    deliveryNote: 'Same-day Phnom Penh',
    imageUrl: null,
  },
  {
    sku: 'HUB-USBC-8IN1',
    name: '8-in-1 USB-C Hub',
    specs: 'USB-C · HDMI 4K · PD 100W',
    priceUsd: '64.00',
    stockQty: 6,
    deliveryNote: 'Next-day province shipping',
    imageUrl: null,
  },
];

const demoSynonyms: (typeof synonyms.$inferInsert)[] = [
  {
    id: 'syn-1',
    label: 'ម៉ៅឥតខ្សែ / wireless mouse',
    phrases: ['ម៉ៅឥតខ្សែ', 'wireless mouse', 'mx3', 'mx master', 'mouse'],
    sku: 'MX-MASTER-3',
    boost: '0.18',
  },
  {
    id: 'syn-2',
    label: 'ឃីប៊តស / white keychron',
    phrases: ['ឃីប៊តស', 'white keychron', 'mechanical', 'keychron', 'k2'],
    sku: 'KEYCHRON-K2',
    boost: '0.15',
  },
  {
    id: 'syn-3',
    label: 'ជើងទម្រ / laptop stand',
    phrases: ['ជើងទម្រ', 'laptop stand', 'riser', 'standing desk', 'តុឈរ'],
    sku: 'DESK-140-PRO',
    boost: '0.14',
  },
  {
    id: 'syn-4',
    label: 'ខ្សែភ្លើង / cable tray',
    phrases: ['ខ្សែភ្លើង', 'cable tray', 'under desk'],
    sku: 'CABLE-TRAY-BLK',
    boost: '0.16',
  },
];

const demoReplyTemplates: (typeof replyTemplates.$inferInsert)[] = [
  {
    key: 'instock',
    bodyKh:
      'បាទ/ចាស {{product_name}} មានក្នុងស្តុក ({{stock_qty}}) តម្លៃ {{price_usd}}។ ដឹកជញ្ជូន {{delivery_note}}។',
    bodyEn:
      '{{product_name}} is in stock ({{stock_qty}} left) at {{price_usd}}. Delivery: {{delivery_note}}.',
  },
  {
    key: 'oos',
    bodyKh:
      'សូមអភ័យទោស {{product_name}} អស់ស្តុកបណ្តោះអាសន្ន។ ម្ចាស់ហាងនឹងឆ្លើយតបវិញឆាប់ៗ។',
    bodyEn:
      'Sorry, {{product_name}} is currently out of stock. Our shop owner will confirm restock ETA shortly.',
  },
  {
    key: 'payment',
    bodyKh:
      'សូមផ្ញើទីតាំង និងរូបភាពវិក្កយបត្រ ABA/KHQR មកកាន់ឆាតនេះ ដើម្បីកក់ {{product_name}} ({{price_usd}})។',
    bodyEn:
      'Please send your delivery address and ABA/KHQR transfer slip here to confirm {{product_name}} ({{price_usd}}).',
  },
];

const demoShopSettings: (typeof shopSettings.$inferInsert)[] = [
  {
    id: 'default',
    confidenceThreshold: '0.85',
    ownerTelegramId: '@shop_owner_kh',
    phnomPenhFeeUsd: '1.50',
    provinceFeeUsd: '2.50',
    freeOverUsd: '120.00',
  },
];

const demoChannelSettings: (typeof channelSettings.$inferInsert)[] = [
  {
    channel: 'Messenger',
    name: 'Messenger',
    webhookPath: '/webhooks/messenger',
    description: 'Text, voice notes, and product photo attachments normalized to message.in.',
    isEnabled: true,
  },
  {
    channel: 'Instagram',
    name: 'Instagram DM',
    webhookPath: '/webhooks/instagram',
    description: 'Story replies, DMs, and image attachments routed to photo.scan.',
    isEnabled: true,
  },
  {
    channel: 'Telegram',
    name: 'Telegram Bot',
    webhookPath: '/webhooks/telegram',
    description: 'Handles customer chats plus inline ask.owner approval callbacks.',
    isEnabled: true,
  },
];

const demoThreads: (typeof threads.$inferInsert)[] = [
  {
    id: 'sreypov',
    externalThreadId: 'thread_msg_8841',
    customerName: 'Sreypov',
    channel: 'Messenger',
    inputType: 'Voice 0:12',
    summary: 'Voice 0:12 · MX Master 3',
    matchedSku: 'MX-MASTER-3',
    matchedDisplay: 'MX Master 3 ($109)',
    confidence: '0.950',
    status: 'Auto-Replied',
    pipelineTrace: [
      { step: '1. message.in', detail: 'Deduplicated msg_99214 (Messenger)', tone: 'warning' },
      { step: '2. voice.decode', detail: 'Khmer speech -> text (0.9s)', tone: 'warning' },
      { step: '3. shop.match', detail: 'SKU: MX-MASTER-3 · qty: 4 · $109', tone: 'primary' },
      { step: '4. check.sure', detail: 'Score 0.95 (>= 0.85) -> Auto-Reply', tone: 'success' },
    ],
  },
  {
    id: 'rithy',
    externalThreadId: 'thread_ig_4429',
    customerName: 'Rithy',
    channel: 'Instagram',
    inputType: 'Voice + Photo',
    summary: 'Voice + Photo · Edifier S880',
    matchedSku: 'EDIFIER-S880',
    matchedDisplay: 'Edifier S880 ($249)',
    confidence: '0.890',
    status: 'Auto-Replied',
    pipelineTrace: [
      { step: '1. message.in', detail: 'Deduplicated ig_77812 (Instagram)', tone: 'warning' },
      { step: '2. photo.scan', detail: 'Matched Edifier S880DB (0.91 cosine)', tone: 'warning' },
      { step: '3. shop.match', detail: 'SKU: EDIFIER-S880 · qty: 3 · $249', tone: 'primary' },
      { step: '4. check.sure', detail: 'Score 0.89 (>= 0.85) -> Auto-Reply', tone: 'success' },
    ],
  },
  {
    id: 'lina',
    externalThreadId: 'thread_tg_1102',
    customerName: 'Lina',
    channel: 'Telegram',
    inputType: 'Text',
    summary: 'Telegram · Sony WH-1000XM5',
    matchedSku: 'SONY-XM5-SLV',
    matchedDisplay: 'Sony WH-1000XM5 ($329)',
    confidence: '0.720',
    status: 'Pending Owner',
    pipelineTrace: [
      { step: '1. message.in', detail: 'Deduplicated tg_55201 (Telegram)', tone: 'warning' },
      { step: '2. shop.match', detail: 'SKU: SONY-XM5-SLV · qty: 1 (low)', tone: 'primary' },
      { step: '3. check.sure', detail: 'Score 0.72 (< 0.85) -> Hold', tone: 'warning' },
      { step: '4. ask.owner', detail: 'Sent inline callback to @shop_owner_kh', tone: 'info' },
    ],
  },
  {
    id: 'vichea',
    externalThreadId: 'thread_tg_0914',
    customerName: 'Vichea',
    channel: 'Telegram',
    inputType: 'Photo',
    summary: 'Photo · Standing Desk 140cm',
    matchedSku: 'DESK-140-PRO',
    matchedDisplay: 'Standing Desk ($380)',
    confidence: '0.910',
    status: 'Auto-Replied',
    pipelineTrace: [
      { step: '1. message.in', detail: 'Deduplicated tg_54980 (Telegram)', tone: 'warning' },
      { step: '2. photo.scan', detail: 'Detected dual-motor walnut frame', tone: 'warning' },
      { step: '3. shop.match', detail: 'SKU: DESK-140-PRO · qty: 7 · $380', tone: 'primary' },
      { step: '4. check.sure', detail: 'Score 0.91 (>= 0.85) -> Auto-Reply', tone: 'success' },
    ],
  },
];

const demoMessages: (typeof messages.$inferInsert)[] = [
  {
    id: 'm1',
    threadId: 'sreypov',
    sender: 'customer',
    body: 'បង MX Master 3 មានអត់បង? តម្លៃប៉ុន្មានដែរ?',
    isVoice: true,
    voiceDuration: '0:12',
  },
  {
    id: 'm2',
    threadId: 'sreypov',
    sender: 'bot',
    body: 'សួស្តីបង! សម្រាប់ Logitech MX Master 3 Mouse គឺមានក្នុងស្តុកស្រាប់បង! តម្លៃ $109.00, ធានា 1 ឆ្នាំ និងដឹកជញ្ជូនឥតគិតថ្លៃ។',
    pipelineTag: 'reply.write -> send',
    skuCard: {
      sku: 'MX-MASTER-3',
      name: 'Logitech MX Master 3',
      price: 109.0,
      qty: 4,
      image: '/assets/images/mx_master_3_mouse_1798100906970.jpg',
    },
  },
  {
    id: 'm3',
    threadId: 'rithy',
    sender: 'customer',
    body: 'Can you check if this Edifier S880DB pair is ready for Siem Reap shipping tomorrow?',
    isVoice: true,
    voiceDuration: '0:08',
    isPhoto: true,
  },
  {
    id: 'm4',
    threadId: 'rithy',
    sender: 'bot',
    body: 'Yes! Edifier S880DB Bookshelf speakers are in stock (3 units) at $249.00. Free next-day shipping to Siem Reap via Virak Buntham.',
    pipelineTag: 'reply.write -> send',
    skuCard: {
      sku: 'EDIFIER-S880',
      name: 'Edifier S880DB Bookshelf',
      price: 249.0,
      qty: 3,
      image: '/assets/images/edifier_s880db_speakers_1798100907404.jpg',
    },
  },
  {
    id: 'm5',
    threadId: 'lina',
    sender: 'customer',
    body: 'Do you still have Sony WH-1000XM5 Silver for tonight delivery?',
  },
  {
    id: 'm6',
    threadId: 'lina',
    sender: 'bot',
    body: 'Checking with our shop owner on the last Silver unit and tonight delivery cutoff. One moment please!',
    pipelineTag: 'ask.owner -> escalated',
  },
  {
    id: 'm7',
    threadId: 'vichea',
    sender: 'customer',
    body: 'តុឈរ 140cm ពណ៌ Walnut នេះមានដំឡើងអោយអត់បង?',
    isPhoto: true,
  },
  {
    id: 'm8',
    threadId: 'vichea',
    sender: 'bot',
    body: 'បាទបង! Standing Desk 140cm (Matte Walnut) មានក្នុងស្តុក 7 គ្រឿង តម្លៃ $380.00 ដឹកជញ្ជូននិងតម្លើងជូនឥតគិតថ្លៃនៅភ្នំពេញបង។',
    pipelineTag: 'reply.write -> send',
    skuCard: {
      sku: 'DESK-140-PRO',
      name: 'Standing Desk 140cm',
      price: 380.0,
      qty: 7,
      image: '/assets/images/standing_desk_walnut_1798100907463.jpg',
    },
  },
];

const demoApprovalTickets: (typeof approvalTickets.$inferInsert)[] = [
  {
    id: '408',
    threadId: 'lina',
    customerName: 'Lina',
    channel: 'Telegram',
    badgeText: '0.72 conf',
    confidence: '0.720',
    customerSummary: 'Sony WH-1000XM5 Silver — verify tonight Phnom Penh delivery & last unit.',
    customerMessage: 'Do you still have Sony WH-1000XM5 Silver for tonight delivery?',
    matchedSku: 'SONY-XM5-SLV',
    matchedLabel: 'Sony WH-1000XM5 (Silver)',
    matchedPriceUsd: '329.00',
    stockQty: 1,
    draftReply:
      'Hi Lina! Sony WH-1000XM5 (Silver) is in stock (1 unit left) at $329.00 with same-day Phnom Penh delivery tonight. Would you like me to reserve it for you?',
    status: 'pending',
    isKhmer: false,
  },
  {
    id: '409',
    customerName: 'Sokha',
    channel: 'Instagram',
    badgeText: 'Low stock (1)',
    confidence: '0.810',
    customerSummary: 'Keychron K2 Pro Brown Switch នៅសល់អត់? (Photo attached)',
    customerMessage: 'Keychron K2 Pro Brown Switch នៅសល់អត់?',
    matchedSku: 'KEYCHRON-K2',
    matchedLabel: 'Keychron K2 Pro (Brown)',
    matchedPriceUsd: '99.00',
    stockQty: 1,
    draftReply:
      'បាទបង Keychron K2 Pro Brown Switch នៅសល់ 1 គ្រឿងចុងក្រោយ តម្លៃ $99.00។ បងចង់កក់ទុកឥឡូវទេបង?',
    status: 'pending',
    isKhmer: true,
  },
  {
    id: '407',
    customerName: 'Pisey',
    channel: 'Messenger',
    badgeText: 'Approved',
    confidence: '0.790',
    customerSummary: 'Standing Desk 140cm + Cable Tray bundle discount request.',
    customerMessage: 'Standing Desk 140cm + Cable Tray bundle discount?',
    matchedSku: 'DESK-140-PRO',
    matchedLabel: 'Standing Desk 140cm + Cable Tray',
    matchedPriceUsd: '395.00',
    stockQty: 7,
    draftReply:
      'សួស្តីបង! សម្រាប់ឈុត Standing Desk 140cm + Cable Tray តម្លៃពិសេស $395 ដឹកជញ្ជូននិងតម្លើងឥតគិតថ្លៃបង!',
    status: 'approved',
    isKhmer: true,
    resolvedNote: 'Sent via Messenger',
    resolvedAt: new Date(),
  },
];

const demoOrders: (typeof orders.$inferInsert)[] = [
  {
    id: 'ORD-9042',
    customerName: 'Sokha Chan',
    channel: 'Messenger',
    phone: '012 884 210',
    address: 'St. 271, Toul Tom Poung, Phnom Penh',
    sku: 'MX-MASTER-3',
    productName: 'Logitech MX Master 3',
    quantity: 1,
    stockBefore: 4,
    deliveryFeeUsd: '1.50',
    deliveryLabel: '+$1.50 delivery',
    totalUsd: '100.50',
    bank: 'ABA Bank · KHQR',
    reference: 'ABA-9928410',
    ocrConfidence: '0.970',
    status: 'pending',
    stockDeducted: false,
  },
  {
    id: 'ORD-9041',
    customerName: 'Dara Pov',
    channel: 'Telegram',
    phone: '096 441 902',
    address: 'Borey Peng Huoth, Boeung Snor, Phnom Penh',
    sku: 'KEYCHRON-K2',
    productName: 'Keychron K2 Wireless',
    quantity: 1,
    stockBefore: 2,
    deliveryFeeUsd: '1.50',
    deliveryLabel: '+$1.50 delivery',
    totalUsd: '80.50',
    bank: 'ACLEDA · KHQR',
    reference: 'ACL-4401928',
    ocrConfidence: '0.930',
    status: 'pending',
    stockDeducted: false,
  },
  {
    id: 'ORD-9040',
    customerName: 'Vanna Keo',
    channel: 'Instagram',
    phone: '017 320 558',
    address: 'Wat Phnom, Daun Penh, Phnom Penh',
    sku: 'STAND-ALU-01',
    productName: 'Aluminum Laptop Stand',
    quantity: 2,
    stockBefore: 14,
    deliveryFeeUsd: '1.50',
    deliveryLabel: '+$1.50 delivery',
    totalUsd: '57.50',
    bank: 'ABA Bank · KHQR',
    reference: 'ABA-9927104',
    ocrConfidence: '0.990',
    status: 'paid',
    stockDeducted: true,
  },
  {
    id: 'ORD-9039',
    customerName: 'Rithy Seng',
    channel: 'Messenger',
    phone: '089 712 340',
    address: 'Siem Reap Town (Virak Buntham)',
    sku: 'HUB-USBC-8IN1',
    productName: '8-in-1 USB-C Hub',
    quantity: 1,
    stockBefore: 7,
    deliveryFeeUsd: '2.50',
    deliveryLabel: '+$2.50 province',
    totalUsd: '66.50',
    bank: 'ABA Bank · KHQR',
    reference: 'ABA-9925991',
    ocrConfidence: '0.980',
    status: 'dispatched',
    stockDeducted: true,
  },
];

const { db, pool } = createDbClient(databaseUrl);

try {
  await db.transaction(async (tx) => {
    for (const row of demoProducts) {
      await tx
        .insert(products)
        .values(row)
        .onConflictDoUpdate({ target: products.sku, set: row });
    }
    for (const row of demoSynonyms) {
      await tx
        .insert(synonyms)
        .values(row)
        .onConflictDoUpdate({ target: synonyms.id, set: row });
    }
    for (const row of demoReplyTemplates) {
      await tx
        .insert(replyTemplates)
        .values(row)
        .onConflictDoUpdate({ target: replyTemplates.key, set: row });
    }
    for (const row of demoShopSettings) {
      await tx
        .insert(shopSettings)
        .values(row)
        .onConflictDoUpdate({ target: shopSettings.id, set: row });
    }
    for (const row of demoChannelSettings) {
      await tx
        .insert(channelSettings)
        .values(row)
        .onConflictDoUpdate({ target: channelSettings.channel, set: row });
    }
    for (const row of demoThreads) {
      await tx
        .insert(threads)
        .values(row)
        .onConflictDoUpdate({ target: threads.id, set: row });
    }
    for (const row of demoMessages) {
      await tx
        .insert(messages)
        .values(row)
        .onConflictDoUpdate({ target: messages.id, set: row });
    }
    for (const row of demoApprovalTickets) {
      await tx
        .insert(approvalTickets)
        .values(row)
        .onConflictDoUpdate({ target: approvalTickets.id, set: row });
    }
    for (const row of demoOrders) {
      await tx
        .insert(orders)
        .values(row)
        .onConflictDoUpdate({ target: orders.id, set: row });
    }
  });

  console.log(
    `Seeded demo data: ${demoProducts.length} products, ${demoSynonyms.length} synonyms, ` +
      `${demoReplyTemplates.length} templates, ${demoChannelSettings.length} channels, ` +
      `${demoThreads.length} threads, ${demoMessages.length} messages, ` +
      `${demoApprovalTickets.length} approvals, ${demoOrders.length} orders.`
  );
} finally {
  await pool.end();
}
