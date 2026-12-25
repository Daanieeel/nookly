CREATE TABLE "blobs_v2" (
	"dataset_id" uuid NOT NULL,
	"blob_id" uuid NOT NULL,
	"size" bigint NOT NULL,
	"author_account" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "blobs_v2_dataset_id_blob_id_pk" PRIMARY KEY("dataset_id","blob_id")
);
--> statement-breakpoint
CREATE TABLE "chain_v2" (
	"dataset_id" uuid NOT NULL,
	"seq" bigint NOT NULL,
	"hash" "bytea" NOT NULL,
	CONSTRAINT "chain_v2_dataset_id_seq_pk" PRIMARY KEY("dataset_id","seq")
);
--> statement-breakpoint
CREATE TABLE "dataset_author_usage" (
	"dataset_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"bytes" bigint DEFAULT 0 NOT NULL,
	"changes" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "dataset_author_usage_dataset_id_account_id_pk" PRIMARY KEY("dataset_id","account_id")
);
--> statement-breakpoint
CREATE TABLE "dataset_epochs" (
	"dataset_id" uuid NOT NULL,
	"epoch" integer NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dataset_epochs_dataset_id_epoch_pk" PRIMARY KEY("dataset_id","epoch")
);
--> statement-breakpoint
CREATE TABLE "dataset_grant_scopes" (
	"grant_id" uuid NOT NULL,
	"scope_id" "bytea" NOT NULL,
	CONSTRAINT "dataset_grant_scopes_grant_id_scope_id_pk" PRIMARY KEY("grant_id","scope_id")
);
--> statement-breakpoint
CREATE TABLE "dataset_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dataset_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"role" text NOT NULL,
	"kd" "bytea" NOT NULL,
	"state" text NOT NULL,
	"legacy_share_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "dataset_grants_role" CHECK ("dataset_grants"."role" IN ('guest-editor', 'guest-commenter')),
	CONSTRAINT "dataset_grants_state" CHECK ("dataset_grants"."state" IN ('awaiting-key', 'active', 'revoked'))
);
--> statement-breakpoint
CREATE TABLE "dataset_members" (
	"dataset_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"role" text NOT NULL,
	"since_log_seq" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dataset_members_dataset_id_account_id_pk" PRIMARY KEY("dataset_id","account_id"),
	CONSTRAINT "dataset_members_role" CHECK ("dataset_members"."role" IN ('owner', 'editor', 'commenter', 'viewer'))
);
--> statement-breakpoint
CREATE TABLE "dataset_notices" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "dataset_notices_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"dataset_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"subject_account" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dataset_notices_kind" CHECK ("dataset_notices"."kind" IN ('account-deleted'))
);
--> statement-breakpoint
CREATE TABLE "datasets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"quota_account_id" uuid NOT NULL,
	"sync_seq" bigint DEFAULT 0 NOT NULL,
	"epoch" integer DEFAULT 0 NOT NULL,
	"generation" integer DEFAULT 1 NOT NULL,
	"log_seq" bigint DEFAULT 0 NOT NULL,
	"log_hash" "bytea" NOT NULL,
	"bytes" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "datasets_kind" CHECK ("datasets"."kind" IN ('personal', 'space', 'public'))
);
--> statement-breakpoint
CREATE TABLE "doc_updates" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "doc_updates_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"dataset_id" uuid NOT NULL,
	"doc_id" "bytea" NOT NULL,
	"envelope" "bytea" NOT NULL,
	"author_account" uuid NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "membership_log" (
	"dataset_id" uuid NOT NULL,
	"seq" bigint NOT NULL,
	"prev_hash" "bytea" NOT NULL,
	"hash" "bytea" NOT NULL,
	"op" integer NOT NULL,
	"entry" "bytea" NOT NULL,
	"author_account" uuid NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "membership_log_dataset_id_seq_pk" PRIMARY KEY("dataset_id","seq")
);
--> statement-breakpoint
CREATE TABLE "records_v2" (
	"dataset_id" uuid NOT NULL,
	"rid" "bytea" NOT NULL,
	"fid" "bytea" NOT NULL,
	"scope_id" "bytea" NOT NULL,
	"bound_class" integer NOT NULL,
	"op" integer NOT NULL,
	"epoch" integer NOT NULL,
	"clock" "bytea" NOT NULL,
	"ct_hash" "bytea" NOT NULL,
	"envelope" "bytea" NOT NULL,
	"author_account" uuid NOT NULL,
	"seq" bigint NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "records_v2_dataset_id_rid_fid_pk" PRIMARY KEY("dataset_id","rid","fid")
);
--> statement-breakpoint
CREATE TABLE "records_v2_history" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "records_v2_history_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"dataset_id" uuid NOT NULL,
	"rid" "bytea" NOT NULL,
	"fid" "bytea" NOT NULL,
	"clock" "bytea" NOT NULL,
	"envelope" "bytea" NOT NULL,
	"author_account" uuid NOT NULL,
	"reason" text NOT NULL,
	"overwritten_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "records_v2_history_reason" CHECK ("records_v2_history"."reason" IN ('replaced', 'older', 'rekeyed'))
);
--> statement-breakpoint
CREATE TABLE "rids_v2" (
	"dataset_id" uuid NOT NULL,
	"rid" "bytea" NOT NULL,
	"family" integer NOT NULL,
	"author_account" uuid,
	CONSTRAINT "rids_v2_dataset_id_rid_pk" PRIMARY KEY("dataset_id","rid")
);
--> statement-breakpoint
ALTER TABLE "blobs_v2" ADD CONSTRAINT "blobs_v2_dataset_id_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."datasets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chain_v2" ADD CONSTRAINT "chain_v2_dataset_id_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."datasets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dataset_author_usage" ADD CONSTRAINT "dataset_author_usage_dataset_id_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."datasets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dataset_epochs" ADD CONSTRAINT "dataset_epochs_dataset_id_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."datasets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dataset_grant_scopes" ADD CONSTRAINT "dataset_grant_scopes_grant_id_dataset_grants_id_fk" FOREIGN KEY ("grant_id") REFERENCES "public"."dataset_grants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dataset_grants" ADD CONSTRAINT "dataset_grants_dataset_id_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."datasets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dataset_grants" ADD CONSTRAINT "dataset_grants_account_id_users_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dataset_members" ADD CONSTRAINT "dataset_members_dataset_id_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."datasets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dataset_members" ADD CONSTRAINT "dataset_members_account_id_users_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dataset_notices" ADD CONSTRAINT "dataset_notices_dataset_id_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."datasets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "datasets" ADD CONSTRAINT "datasets_quota_account_id_users_id_fk" FOREIGN KEY ("quota_account_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doc_updates" ADD CONSTRAINT "doc_updates_dataset_id_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."datasets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_log" ADD CONSTRAINT "membership_log_dataset_id_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."datasets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "records_v2" ADD CONSTRAINT "records_v2_dataset_id_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."datasets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "records_v2_history" ADD CONSTRAINT "records_v2_history_dataset_id_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."datasets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rids_v2" ADD CONSTRAINT "rids_v2_dataset_id_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."datasets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dataset_grants_dataset" ON "dataset_grants" USING btree ("dataset_id");--> statement-breakpoint
CREATE INDEX "dataset_grants_account" ON "dataset_grants" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "dataset_members_account" ON "dataset_members" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "dataset_notices_dataset" ON "dataset_notices" USING btree ("dataset_id","id");--> statement-breakpoint
CREATE INDEX "datasets_quota_account" ON "datasets" USING btree ("quota_account_id");--> statement-breakpoint
CREATE INDEX "doc_updates_doc" ON "doc_updates" USING btree ("dataset_id","doc_id","id");--> statement-breakpoint
CREATE INDEX "records_v2_dataset_seq" ON "records_v2" USING btree ("dataset_id","seq");--> statement-breakpoint
CREATE INDEX "records_v2_history_cell" ON "records_v2_history" USING btree ("dataset_id","rid","fid");--> statement-breakpoint
-- The membership log and the hash chain only grow: no entry is ever changed.
CREATE FUNCTION "v2_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append only', TG_TABLE_NAME;
END $$;--> statement-breakpoint
CREATE TRIGGER "membership_log_append_only" BEFORE UPDATE ON "membership_log"
FOR EACH ROW EXECUTE FUNCTION "v2_append_only"();--> statement-breakpoint
CREATE TRIGGER "chain_v2_append_only" BEFORE UPDATE ON "chain_v2"
FOR EACH ROW EXECUTE FUNCTION "v2_append_only"();
