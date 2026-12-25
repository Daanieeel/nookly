import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { migrateDatabase } from "../src/db/client.ts";
import {
  HOOK_TIMEOUT,
  type TestServer,
  addTask,
  device,
  startServer,
  syncOnce,
  account,
} from "./helpers.ts";
import { v2Account } from "./v2-helpers.ts";

/// Taking v2 out again (`scripts/rollback-v2.sql`) must leave everything v1 as it was, and
/// the next start must set v2 up again.

let server: TestServer | null = null;
afterEach(async () => {
  await server?.stop();
  server = null;
}, HOOK_TIMEOUT);

const V2_TABLES = [
  "account_e2ee_on",
  "blobs_v2",
  "chain_v2",
  "dataset_author_usage",
  "dataset_epochs",
  "dataset_grant_scopes",
  "dataset_grants",
  "dataset_members",
  "dataset_notices",
  "datasets",
  "doc_updates",
  "membership_log",
  "records_v2",
  "records_v2_history",
  "rids_v2",
];

/// Every table outside v2 with a digest of all its rows and of its columns.
async function v1Fingerprint(s: TestServer) {
  const tables = await s.sql<{ name: string }[]>`
    SELECT table_name AS name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name`;
  const out: Record<string, string> = {};
  for (const { name } of tables) {
    if (V2_TABLES.includes(name)) continue;
    const [row] = await s.sql.unsafe<{ digest: string }[]>(
      `SELECT md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) AS digest FROM "${name}" t`,
    );
    const columns = await s.sql<{ c: string }[]>`
      SELECT column_name || ':' || data_type || ':' || is_nullable AS c
      FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ${name}
      ORDER BY column_name`;
    out[name] = `${row.digest} ${columns.map((c) => c.c).join(",")}`;
  }
  return out;
}

const existing = async (s: TestServer) =>
  (
    await s.sql<{ name: string }[]>`
      SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public'`
  )
    .map((r) => r.name)
    .filter((n) => V2_TABLES.includes(n));

describe("rolling v2 back", () => {
  it("drops every v2 table and leaves v1 as it was, and the next start sets v2 up again", async () => {
    server = await startServer({ E2EE: "true" });
    // v1 data: an account, a device with a task, synced.
    const { api } = await account(server, "grace");
    const phone = device(api);
    await phone.engine.enable();
    addTask(phone, "t1", "Keep me");
    await syncOnce(phone);
    // v2 data of another account, so every v2 table that can hold something does.
    const ada = await v2Account(server, "ada");
    const id = await ada.create("space");
    await ada.pushOne(ada.cell(id));
    await ada.create("personal");
    await ada.json("/v2/account/e2ee", { state: "on" });
    expect((await existing(server)).sort()).toEqual([...V2_TABLES].sort());

    const before = await v1Fingerprint(server);
    const [{ rows: rowsBefore }] = await server.sql<{ rows: number }[]>`
      SELECT count(*)::int AS rows FROM records`;
    const script = readFileSync(join(import.meta.dir, "..", "scripts", "rollback-v2.sql"), "utf8");
    await server.sql.begin((tx) => tx.unsafe(script));

    expect(await existing(server)).toEqual([]);
    expect(await v1Fingerprint(server)).toEqual(before);
    const [{ count }] = await server.sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations`;
    expect(count).toBe(9);

    // The next start sets v2 up from nothing, and v1 still syncs.
    await migrateDatabase(server.db);
    expect((await existing(server)).sort()).toEqual([...V2_TABLES].sort());
    expect(await v1Fingerprint(server)).toEqual(before);
    addTask(phone, "t2", "Still works", 2);
    await syncOnce(phone);
    const [{ rows }] = await server.sql<{ rows: number }[]>`
      SELECT count(*)::int AS rows FROM records`;
    expect(rows).toBeGreaterThan(rowsBefore);
  });
});
