CREATE TYPE "public"."conversation_channel" AS ENUM('CUSTOMER', 'SELLER');--> statement-breakpoint
CREATE TYPE "public"."chat_message_role" AS ENUM('USER', 'ASSISTANT');--> statement-breakpoint
CREATE TYPE "public"."order_source" AS ENUM('MENU', 'CUSTOMER_CHAT', 'SELLER_CHAT');--> statement-breakpoint
CREATE TYPE "public"."promotion_type" AS ENUM('FIXED', 'PERCENT');--> statement-breakpoint
CREATE TABLE "agent_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"tool_call_id" text NOT NULL,
	"tool" text NOT NULL,
	"input_redacted" jsonb NOT NULL,
	"result_status" text NOT NULL,
	"elapsed_ms" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_actions_run_id_tool_call_id_unique" UNIQUE("run_id","tool_call_id")
);
--> statement-breakpoint
CREATE TABLE "agent_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"actor_kind" "conversation_channel" NOT NULL,
	"model" text NOT NULL,
	"state" text DEFAULT 'RUNNING' NOT NULL,
	"tokens_in" integer DEFAULT 0 NOT NULL,
	"tokens_out" integer DEFAULT 0 NOT NULL,
	"reserved_tokens" integer DEFAULT 0 NOT NULL,
	"elapsed_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_runs_request_id_unique" UNIQUE("request_id")
);
--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"channel" "conversation_channel" NOT NULL,
	"guest_hash" text,
	"seller_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversations_store_id_guest_hash_unique" UNIQUE("store_id","guest_hash"),
	CONSTRAINT "conversations_store_id_seller_id_unique" UNIQUE("store_id","seller_id"),
	CONSTRAINT "conversation_actor" CHECK (("conversations"."channel" = 'CUSTOMER' and "conversations"."guest_hash" is not null and "conversations"."seller_id" is null) or
    ("conversations"."channel" = 'SELLER' and "conversations"."seller_id" is not null and "conversations"."guest_hash" is null))
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"role" "chat_message_role" NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "promotions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"code" text NOT NULL,
	"type" "promotion_type" NOT NULL,
	"value" integer NOT NULL,
	"min_spend" integer DEFAULT 0 NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "promotions_store_id_code_unique" UNIQUE("store_id","code"),
	CONSTRAINT "promotion_valid" CHECK ("promotions"."value" > 0 and "promotions"."min_spend" >= 0 and
  "promotions"."start_at" < "promotions"."end_at" and ("promotions"."type" <> 'PERCENT' or "promotions"."value" <= 100))
);
--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "guest_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "conversation_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "source" "order_source" DEFAULT 'MENU' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "subtotal" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "discount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "promotion_code" text;--> statement-breakpoint
ALTER TABLE "agent_actions" ADD CONSTRAINT "agent_actions_run_id_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."agent_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_guest_hash_guest_sessions_hash_fk" FOREIGN KEY ("guest_hash") REFERENCES "public"."guest_sessions"("hash") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_seller_id_users_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_actions_run_id_created_at_index" ON "agent_actions" USING btree ("run_id","created_at");--> statement-breakpoint
CREATE INDEX "agent_runs_created_at_index" ON "agent_runs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "agent_runs_conversation_id_created_at_index" ON "agent_runs" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_runs_one_active_per_conversation" ON "agent_runs" USING btree ("conversation_id") WHERE "agent_runs"."state" = 'RUNNING';--> statement-breakpoint
CREATE INDEX "messages_conversation_id_created_at_id_index" ON "messages" USING btree ("conversation_id","created_at","id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "orders_conversation_id_created_at_index" ON "orders" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_one_pending_per_conversation" ON "orders" USING btree ("conversation_id") WHERE "orders"."status" = 'PENDING_CONFIRMATION';--> statement-breakpoint
UPDATE "orders" SET "subtotal" = "total";--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_pricing" CHECK ("orders"."discount" >= 0 and "orders"."subtotal" = "orders"."total" + "orders"."discount");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "order_source_actor" CHECK (("orders"."source" = 'MENU' and "orders"."guest_hash" is not null and "orders"."conversation_id" is null) or
    ("orders"."source" = 'CUSTOMER_CHAT' and "orders"."guest_hash" is not null and "orders"."conversation_id" is not null) or
    ("orders"."source" = 'SELLER_CHAT' and "orders"."guest_hash" is null and "orders"."conversation_id" is not null));
