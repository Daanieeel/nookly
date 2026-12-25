-- Takes the end to end encrypted sync (v2, migrations 0009_e2ee_v2 and 0010_e2ee_account_state)
-- out of a database again, for a server that has to go back to the release before it.
-- Only v2 tables go: every v1
-- table, row and column stays as it was (`test/v2-rollback.test.ts`). Every v2 row is lost,
-- so run it only before any device moved its data to v2, after a backup.
--
--   psql "$DATABASE_URL" --single-transaction -f scripts/rollback-v2.sql
--
-- It also forgets that the migration ran, so starting the newer server again sets v2 up
-- from scratch.
DROP TABLE IF EXISTS "account_e2ee_on";
DROP TABLE IF EXISTS "dataset_grant_scopes";
DROP TABLE IF EXISTS "dataset_grants";
DROP TABLE IF EXISTS "dataset_members";
DROP TABLE IF EXISTS "dataset_epochs";
DROP TABLE IF EXISTS "dataset_notices";
DROP TABLE IF EXISTS "dataset_author_usage";
DROP TABLE IF EXISTS "membership_log";
DROP TABLE IF EXISTS "records_v2_history";
DROP TABLE IF EXISTS "records_v2";
DROP TABLE IF EXISTS "rids_v2";
DROP TABLE IF EXISTS "chain_v2";
DROP TABLE IF EXISTS "blobs_v2";
DROP TABLE IF EXISTS "doc_updates";
DROP TABLE IF EXISTS "datasets";
DROP FUNCTION IF EXISTS "v2_append_only"();
DELETE FROM "drizzle"."__drizzle_migrations" WHERE "created_at" IN (1796839011592, 1796856133721);
