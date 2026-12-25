import { afterEach, describe, expect, it } from "bun:test";
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { HOOK_TIMEOUT, PASSWORD, type TestServer, startServer } from "./helpers.ts";

/// A release of the apps from before the encrypted sync, run against this server with the
/// switch off and on: the same sign in, the same sync, the same answers. The old code is the
/// real code of that release (`git archive` of its tag, kept in `.old-clients`, not in git);
/// without the tag in the checkout these tests are skipped and say so.

const ROOT = join(import.meta.dir, "..", "..", "..");
const RELEASES = ["v1.0.3"] as const;

async function fetchRelease(tag: string) {
  const dir = join(import.meta.dir, "..", ".old-clients", tag);
  if (existsSync(join(dir, "packages/shared/src/sync/index.ts"))) return dir;
  const archive = Bun.spawnSync(
    ["git", "archive", tag, "packages/shared", "apps/server/package.json"],
    {
      cwd: ROOT,
    },
  );
  if (archive.exitCode !== 0) return null;
  Bun.spawnSync(["mkdir", "-p", dir]);
  const untar = Bun.spawnSync(["tar", "-x", "-C", dir], { stdin: archive.stdout });
  return untar.exitCode === 0 ? dir : null;
}

/// What the old code gives the test; its own types are not this repository's.
interface OldShared {
  api: {
    ApiClient: new (options: {
      baseUrl: string;
      tokens: { load(): Promise<string | null>; save(token: string | null): Promise<void> };
    }) => {
      signUp(input: { username: string; password: string }, device: DeviceInfo): Promise<Wire>;
      signIn(identifier: string, password: string, device: DeviceInfo): Promise<Wire>;
      syncTransport(): {
        pull(request: { cursors: Record<string, number> }): Promise<{
          datasets: ({ hasMore: boolean } & { [key: string]: Wire })[];
          removed: string[];
        }>;
        push(request: { changes: Wire[] }): Promise<{ results: Wire[] }>;
      };
    };
  };
  sync: {
    SyncEngine: new (options: { driver: object }) => OldEngine;
    localSchemaStatements(): string[];
    seedStatements(): { sql: string; params: (string | number | null)[] }[];
    serverMessageSchema: { safeParse(value: Wire): { success: boolean } };
  };
}
/// What crosses the wire: JSON the old code builds and this test only passes along.
type Wire = string | number | boolean | null | Wire[] | { [key: string]: Wire };
interface DeviceInfo {
  name: string;
  platform: string;
}
interface OldEngine {
  enable(): Promise<void>;
  cursors(): Promise<Record<string, number>>;
  forget(dataset: string): Promise<void>;
  apply(datasets: Wire[]): Promise<void>;
  collect(): Promise<{ change: Wire }[]>;
  acknowledge(planned: { change: Wire }[], results: Wire[]): Promise<void>;
}

const releases = new Map<string, { dir: string; shared: OldShared } | null>();
async function load(tag: string) {
  if (releases.has(tag)) return releases.get(tag) ?? null;
  const dir = await fetchRelease(tag);
  if (!dir) {
    console.warn(`${tag} is not in this checkout: its client is not run against the server`);
    releases.set(tag, null);
    return null;
  }
  const at = join(dir, "packages/shared/src");
  // SAFETY: the modules of that release; `OldShared` names only what the test calls.
  const shared: OldShared = {
    api: await import(join(at, "api/index.ts")),
    sync: await import(join(at, "sync/index.ts")),
  };
  const loaded = { dir, shared };
  releases.set(tag, loaded);
  return loaded;
}

/// A device of the old release: its own database, built as that release builds it.
function oldDevice(shared: OldShared, baseUrl: string) {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const sql of shared.sync.localSchemaStatements()) db.exec(sql);
  for (const seed of shared.sync.seedStatements()) db.query(seed.sql).run(...seed.params);
  const driver = {
    async query(sql: string, params: (string | number | null)[]) {
      return db.query(sql).all(...params);
    },
    async batch(
      statements: {
        sql: string;
        params: (string | number | null)[];
        expect?: string | number | null;
      }[],
    ) {
      db.exec("BEGIN");
      try {
        for (const [index, s] of statements.entries()) {
          if (s.expect !== undefined) {
            const row = db.query(s.sql).values(...s.params)[0];
            if ((row?.[0] ?? null) !== s.expect) {
              db.exec("ROLLBACK");
              return { outcome: "stale", index };
            }
          } else db.query(s.sql).run(...s.params);
        }
        db.exec("COMMIT");
        return { outcome: "done" };
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
  let token: string | null = null;
  const api = new shared.api.ApiClient({
    baseUrl,
    tokens: {
      load: async () => token,
      save: async (next) => {
        token = next;
      },
    },
  });
  const engine = new shared.sync.SyncEngine({ driver });
  const stamp = new Date().toISOString();
  return {
    api,
    engine,
    db,
    add(id: string, title: string) {
      db.query(
        "INSERT OR IGNORE INTO spaces (id, name, color, created_at, updated_at) VALUES ('space-1', 'Personal', 'blue', ?, ?)",
      ).run(stamp, stamp);
      db.query(
        "INSERT INTO entities (id, space_id, type, title, created_at, updated_at, key_prefix, key_number) VALUES (?, 'space-1', 'task', ?, ?, ?, 'TSK', 1)",
      ).run(id, title, stamp, stamp);
      db.query("INSERT INTO tasks (entity_id, status_id) VALUES (?, 'todo')").run(id);
    },
    title(id: string) {
      return (
        db.query<{ title: string }, [string]>("SELECT title FROM entities WHERE id = ?").get(id)
          ?.title ?? null
      );
    },
    async sync() {
      const transport = api.syncTransport();
      const pull = async () => {
        for (;;) {
          const response = await transport.pull({ cursors: await engine.cursors() });
          for (const gone of response.removed) await engine.forget(gone);
          await engine.apply(response.datasets);
          if (!response.datasets.some((x) => x.hasMore)) return;
        }
      };
      await pull();
      for (;;) {
        const planned = await engine.collect();
        if (planned.length === 0) break;
        await engine.acknowledge(
          planned,
          (await transport.push({ changes: planned.map((p) => p.change) })).results,
        );
      }
      await pull();
    },
  };
}

let server: TestServer | null = null;
afterEach(async () => {
  await server?.stop();
  server = null;
}, HOOK_TIMEOUT);

for (const tag of RELEASES) {
  for (const e2ee of ["false", "true"]) {
    describe(`${tag} against a server with e2ee ${e2ee === "true" ? "on" : "off"}`, () => {
      it("signs in, syncs two devices and ignores what it doesn't know", async () => {
        const old = await load(tag);
        if (!old) return;
        server = await startServer({ E2EE: e2ee });
        const phone = { name: "iPhone", platform: "ios" };
        const a = oldDevice(old.shared, server.baseUrl);
        await a.api.signUp(
          { username: "ada", password: PASSWORD },
          { name: "Mac", platform: "macos" },
        );
        const b = oldDevice(old.shared, server.baseUrl);
        await b.api.signIn("ada", PASSWORD, phone);
        await a.engine.enable();
        await b.engine.enable();
        a.add("t1", "Buy milk");
        await a.sync();
        await b.sync();
        expect(b.title("t1")).toBe("Buy milk");
        b.db.query("UPDATE entities SET title = 'Buy oat milk' WHERE id = 't1'").run();
        await b.sync();
        await a.sync();
        expect(a.title("t1")).toBe("Buy oat milk");
      });

      it("takes the live notice of an encrypted dataset for a message it can skip", () => {
        const notice = { type: "dataset-changes", dataset: crypto.randomUUID() };
        return load(tag).then((old) => {
          if (!old) return;
          expect(old.shared.sync.serverMessageSchema.safeParse(notice).success).toBe(false);
        });
      });
    });
  }
}
