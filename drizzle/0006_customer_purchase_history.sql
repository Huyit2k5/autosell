CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"guest_hash" text,
	"name" text NOT NULL,
	"search_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customers_store_id_id_unique" UNIQUE("store_id","id"),
	CONSTRAINT "customers_store_id_guest_hash_search_name_unique" UNIQUE("store_id","guest_hash","search_name")
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "customer_id" uuid;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_guest_hash_guest_sessions_hash_fk" FOREIGN KEY ("guest_hash") REFERENCES "public"."guest_sessions"("hash") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customers_store_id_search_name_index" ON "customers" USING btree ("store_id","search_name");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_store_customer_fk" FOREIGN KEY ("store_id","customer_id") REFERENCES "public"."customers"("store_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "orders_store_id_customer_id_created_at_index" ON "orders" USING btree ("store_id","customer_id","created_at");
--> statement-breakpoint
-- Reuse an identity for matching names within a guest session. Older seller
-- orders have no guest identifier, so never merge those by name alone.
WITH named AS (
	SELECT "id", "store_id", "guest_hash", "customer_name", "created_at",
		btrim(regexp_replace(regexp_replace(translate(lower(normalize("customer_name", NFD)), 'Đđ', 'dd'),
			U&'[\0300-\036f]', '', 'g'), '[[:space:]]+', ' ', 'g')) AS "search_name"
	FROM "orders"
), represented AS (
	SELECT *, first_value("id") OVER (
		PARTITION BY "store_id", "guest_hash", "search_name", CASE WHEN "guest_hash" IS NULL THEN "id" END
		ORDER BY "created_at" DESC, "id" DESC
	) AS "customer_id"
	FROM named WHERE "search_name" NOT IN ('', 'khach chat')
), inserted AS (
	INSERT INTO "customers" ("id", "store_id", "guest_hash", "name", "search_name", "created_at")
	SELECT "customer_id", "store_id", "guest_hash", "customer_name", "search_name", "created_at"
	FROM represented WHERE "id" = "customer_id"
	RETURNING "id"
)
UPDATE "orders" AS target SET "customer_id" = represented."customer_id"
FROM represented JOIN inserted ON inserted."id" = represented."customer_id"
WHERE target."id" = represented."id";
