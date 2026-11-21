ALTER TABLE "promotions" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN "delivery_policy" text;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN "returns_policy" text;--> statement-breakpoint
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_store_customer_fk" FOREIGN KEY ("store_id","customer_id") REFERENCES "public"."customers"("store_id","id") ON DELETE no action ON UPDATE no action;