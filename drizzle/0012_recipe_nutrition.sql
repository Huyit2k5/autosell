-- Idempotent: databases that applied the earlier numbering of this change already hold the table and column,
-- and skipped customer_draft_submission, which sorted before them, so the enum value is added here as well.
ALTER TYPE "public"."order_status" ADD VALUE IF NOT EXISTS 'CUSTOMER_DRAFT';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ingredients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"kcal_per_100" integer NOT NULL,
	"source" text DEFAULT 'recipe' NOT NULL,
	CONSTRAINT "ingredients_store_id_code_unique" UNIQUE("store_id","code"),
	CONSTRAINT "ingredient_kcal_range" CHECK ("ingredients"."kcal_per_100" between 0 and 1000)
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "recipe" jsonb;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "ingredients" ADD CONSTRAINT "ingredients_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
