ALTER TABLE "product_option_groups" ADD COLUMN "default_choice" text;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "topping_details" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "flavor" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "ingredients" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "included_toppings" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "toppings" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "max_toppings" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
UPDATE "product_option_groups" AS "groups" SET "default_choice" = (
  SELECT "code" FROM "product_options" WHERE "group_id" = "groups"."id" ORDER BY "position", "id" LIMIT 1
);
