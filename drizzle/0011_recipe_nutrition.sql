CREATE TABLE "ingredients" (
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
ALTER TABLE "products" ADD COLUMN "recipe" jsonb;--> statement-breakpoint
ALTER TABLE "ingredients" ADD CONSTRAINT "ingredients_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;