CREATE TABLE "account_e2ee_on" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"turned_on_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account_e2ee_on" ADD CONSTRAINT "account_e2ee_on_account_id_users_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;