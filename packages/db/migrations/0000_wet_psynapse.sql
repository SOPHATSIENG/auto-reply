CREATE TABLE "approval_tickets" (
	"id" text PRIMARY KEY NOT NULL,
	"thread_id" text,
	"customer_name" text NOT NULL,
	"channel" text NOT NULL,
	"badge_text" text NOT NULL,
	"confidence" numeric(4, 3) NOT NULL,
	"customer_summary" text NOT NULL,
	"customer_message" text NOT NULL,
	"matched_sku" text NOT NULL,
	"matched_label" text NOT NULL,
	"matched_price_usd" numeric(10, 2) NOT NULL,
	"stock_qty" integer NOT NULL,
	"draft_reply" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"is_khmer" boolean DEFAULT false NOT NULL,
	"resolved_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "approval_tickets_channel_valid" CHECK (channel in ('Messenger', 'Instagram', 'Telegram')),
	CONSTRAINT "approval_tickets_status_valid" CHECK ("approval_tickets"."status" in ('pending', 'approved', 'oos')),
	CONSTRAINT "approval_tickets_stock_qty_non_negative" CHECK ("approval_tickets"."stock_qty" >= 0)
);
--> statement-breakpoint
CREATE TABLE "channel_settings" (
	"channel" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"webhook_path" text NOT NULL,
	"description" text NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	CONSTRAINT "channel_settings_channel_valid" CHECK (channel in ('Messenger', 'Instagram', 'Telegram'))
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" text PRIMARY KEY NOT NULL,
	"thread_id" text NOT NULL,
	"external_message_id" text,
	"sender" text NOT NULL,
	"body" text NOT NULL,
	"is_voice" boolean DEFAULT false NOT NULL,
	"voice_duration" text,
	"is_photo" boolean DEFAULT false NOT NULL,
	"sku_card" jsonb,
	"pipeline_tag" text,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "messages_sender_valid" CHECK ("messages"."sender" in ('customer', 'bot', 'owner'))
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" text PRIMARY KEY NOT NULL,
	"customer_name" text NOT NULL,
	"channel" text NOT NULL,
	"phone" text NOT NULL,
	"address" text NOT NULL,
	"sku" text NOT NULL,
	"product_name" text NOT NULL,
	"quantity" integer NOT NULL,
	"stock_before" integer NOT NULL,
	"delivery_fee_usd" numeric(10, 2) NOT NULL,
	"delivery_label" text NOT NULL,
	"total_usd" numeric(10, 2) NOT NULL,
	"bank" text NOT NULL,
	"reference" text NOT NULL,
	"ocr_confidence" numeric(4, 3) NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"stock_deducted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_channel_valid" CHECK (channel in ('Messenger', 'Instagram', 'Telegram')),
	CONSTRAINT "orders_status_valid" CHECK ("orders"."status" in ('pending', 'paid', 'dispatched')),
	CONSTRAINT "orders_quantity_positive" CHECK ("orders"."quantity" > 0),
	CONSTRAINT "orders_stock_before_non_negative" CHECK ("orders"."stock_before" >= 0)
);
--> statement-breakpoint
CREATE TABLE "products" (
	"sku" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"specs" text NOT NULL,
	"price_usd" numeric(10, 2) NOT NULL,
	"stock_qty" integer DEFAULT 0 NOT NULL,
	"delivery_note" text NOT NULL,
	"image_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_stock_qty_non_negative" CHECK ("products"."stock_qty" >= 0)
);
--> statement-breakpoint
CREATE TABLE "reply_templates" (
	"key" text PRIMARY KEY NOT NULL,
	"body_kh" text NOT NULL,
	"body_en" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reply_templates_key_valid" CHECK ("reply_templates"."key" in ('instock', 'oos', 'payment'))
);
--> statement-breakpoint
CREATE TABLE "shop_settings" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
	"confidence_threshold" numeric(4, 2) DEFAULT '0.85' NOT NULL,
	"owner_telegram_id" text NOT NULL,
	"phnom_penh_fee_usd" numeric(10, 2) NOT NULL,
	"province_fee_usd" numeric(10, 2) NOT NULL,
	"free_over_usd" numeric(10, 2) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shop_settings_confidence_threshold_range" CHECK ("shop_settings"."confidence_threshold" >= 0.50 and "shop_settings"."confidence_threshold" <= 0.99),
	CONSTRAINT "shop_settings_free_over_non_negative" CHECK ("shop_settings"."free_over_usd" >= 0)
);
--> statement-breakpoint
CREATE TABLE "synonyms" (
	"id" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"phrases" text[] NOT NULL,
	"sku" text NOT NULL,
	"boost" numeric(4, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "threads" (
	"id" text PRIMARY KEY NOT NULL,
	"external_thread_id" text NOT NULL,
	"customer_name" text NOT NULL,
	"channel" text NOT NULL,
	"input_type" text NOT NULL,
	"summary" text NOT NULL,
	"matched_sku" text,
	"matched_display" text,
	"confidence" numeric(4, 3) NOT NULL,
	"status" text NOT NULL,
	"pipeline_trace" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "threads_channel_valid" CHECK (channel in ('Messenger', 'Instagram', 'Telegram')),
	CONSTRAINT "threads_status_valid" CHECK ("threads"."status" in ('Auto-Replied', 'Pending Owner', 'Owner Replied'))
);
--> statement-breakpoint
CREATE TABLE "webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"channel" text NOT NULL,
	"external_message_id" text NOT NULL,
	"payload" jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	CONSTRAINT "webhook_events_channel_valid" CHECK (channel in ('Messenger', 'Instagram', 'Telegram'))
);
--> statement-breakpoint
ALTER TABLE "approval_tickets" ADD CONSTRAINT "approval_tickets_thread_id_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."threads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approval_tickets" ADD CONSTRAINT "approval_tickets_matched_sku_products_sku_fk" FOREIGN KEY ("matched_sku") REFERENCES "public"."products"("sku") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_thread_id_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_sku_products_sku_fk" FOREIGN KEY ("sku") REFERENCES "public"."products"("sku") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "synonyms" ADD CONSTRAINT "synonyms_sku_products_sku_fk" FOREIGN KEY ("sku") REFERENCES "public"."products"("sku") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "threads" ADD CONSTRAINT "threads_matched_sku_products_sku_fk" FOREIGN KEY ("matched_sku") REFERENCES "public"."products"("sku") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "approval_tickets_status_idx" ON "approval_tickets" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "messages_external_message_id_unique" ON "messages" USING btree ("external_message_id");--> statement-breakpoint
CREATE INDEX "messages_thread_id_idx" ON "messages" USING btree ("thread_id");--> statement-breakpoint
CREATE INDEX "orders_status_idx" ON "orders" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "threads_external_thread_id_unique" ON "threads" USING btree ("channel","external_thread_id");--> statement-breakpoint
CREATE INDEX "threads_channel_idx" ON "threads" USING btree ("channel");--> statement-breakpoint
CREATE UNIQUE INDEX "webhook_events_channel_message_unique" ON "webhook_events" USING btree ("channel","external_message_id");