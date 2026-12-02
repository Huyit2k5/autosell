ALTER TABLE "conversations" DROP CONSTRAINT "conversations_store_id_guest_hash_unique";--> statement-breakpoint
ALTER TABLE "conversations" DROP CONSTRAINT "conversations_store_id_seller_id_unique";--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "summary" text;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "summary_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE INDEX "conversations_store_id_guest_hash_updated_at_index" ON "conversations" USING btree ("store_id","guest_hash","updated_at");--> statement-breakpoint
CREATE INDEX "conversations_store_id_seller_id_updated_at_index" ON "conversations" USING btree ("store_id","seller_id","updated_at");