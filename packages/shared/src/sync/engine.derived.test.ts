import { describe, expect, it } from "vitest";
import { SyncEngine } from "./engine.ts";
import { MemoryServer } from "./testing/memory-server.ts";
import { NodeSqliteDriver } from "./testing/node-driver.ts";

let ids = 0;
const nextId = () => `00000000-0000-4000-9000-${String(++ids).padStart(12, "0")}`;

function device() {
  const driver = new NodeSqliteDriver();
  let time = Date.parse("2026-11-28T10:00:00Z");
  const engine = new SyncEngine({ driver, now: () => time, newId: nextId });
  return {
    driver,
    engine,
    /// Reads a file's text at a time of its own: the triggers date changes by the
    /// database's clock, too close together here to tell apart.
    changedAt(iso: string) {
      time = Math.max(time, Date.parse(iso));
      driver.exec("UPDATE sync_dirty SET changed_at = ? WHERE tbl = 'file_texts'", Date.parse(iso));
    },
  };
}
type Device = ReturnType<typeof device>;

const TIME = "2026-11-28T09:00:00.000000000+00:00";

async function pull(d: Device, server: MemoryServer) {
  const response = server.pull({ cursors: await d.engine.cursors() });
  await d.engine.apply(response.datasets);
}

async function push(d: Device, server: MemoryServer) {
  const planned = await d.engine.collect();
  const response = server.push({ changes: planned.map((p) => p.change) });
  await d.engine.acknowledge(planned, response.results);
}

async function sync(d: Device, server: MemoryServer) {
  await pull(d, server);
  await push(d, server);
  await pull(d, server);
}

function addFile(d: Device) {
  d.driver.exec(
    "INSERT INTO spaces (id, name, color, created_at, updated_at) VALUES ('space-1', 'Uni', 'blue', ?, ?)",
    TIME,
    TIME,
  );
  d.driver.exec(
    "INSERT INTO entities (id, space_id, type, title, created_at, updated_at, key_prefix, key_number) VALUES ('f1', 'space-1', 'file', 'Scan', ?, ?, 'FIL', 1)",
    TIME,
    TIME,
  );
  d.driver.exec("INSERT INTO files (entity_id, original_filename) VALUES ('f1', 'scan.pdf')");
}

function readFile(d: Device, source: string, path: string) {
  d.driver.exec(
    `INSERT INTO file_texts (id, entity_id, platform, source_blob, status, engine_version, blob, path, updated_at)
     VALUES ('f1:macos', 'f1', 'macos', ?, 'text', 1, NULL, ?, ?)
     ON CONFLICT (id) DO UPDATE SET source_blob = excluded.source_blob, path = excluded.path, updated_at = excluded.updated_at`,
    source,
    path,
    TIME,
  );
}

const result = (d: Device) =>
  d.driver.rows("SELECT source_blob, path FROM file_texts WHERE id = 'f1:macos'")[0];

async function pair() {
  const server = new MemoryServer();
  const a = device();
  const b = device();
  await a.engine.enable();
  await b.engine.enable();
  addFile(a);
  await sync(a, server);
  await sync(b, server);
  return { server, a, b };
}

describe("text read from files", () => {
  it("arrives on the other device without this one's path", async () => {
    const { server, a, b } = await pair();
    readFile(a, "one", "/a/file-text/x.txt.gz");
    await sync(a, server);
    await sync(b, server);
    expect(result(b)).toEqual({ source_blob: "one", path: null });
  });

  it("takes the newer of two readings whole, and keeps no clash to decide", async () => {
    const { server, a, b } = await pair();
    readFile(a, "older", "/a/x");
    a.changedAt("2026-11-28T11:00:00Z");
    readFile(b, "newer", "/b/y");
    b.changedAt("2026-11-28T12:00:00Z");
    await sync(b, server);
    await sync(a, server);

    // The copy this device made belongs to the reading that lost.
    expect(result(a)).toEqual({ source_blob: "newer", path: null });
    expect(await a.engine.conflicts()).toEqual([]);
    expect(await b.engine.conflicts()).toEqual([]);
  });

  it("keeps this device's copy when the other change describes the same contents", async () => {
    const { server, a, b } = await pair();
    readFile(a, "same", "/a/x");
    await sync(a, server);
    await sync(b, server);
    b.driver.exec("UPDATE file_texts SET path = '/b/downloaded' WHERE id = 'f1:macos'");
    a.driver.exec("UPDATE file_texts SET blob = 'sha' WHERE id = 'f1:macos'");
    await sync(a, server);
    await sync(b, server);
    expect(result(b)).toEqual({ source_blob: "same", path: "/b/downloaded" });
  });

  it("goes with its file without a clash, even when it was never sent", async () => {
    const { server, a, b } = await pair();
    readFile(b, "one", "/b/y");
    a.driver.exec("DELETE FROM files WHERE entity_id = 'f1'");
    a.driver.exec("DELETE FROM entities WHERE id = 'f1'");
    await sync(a, server);
    await pull(b, server);

    expect(result(b)).toBeUndefined();
    const clashes = await b.engine.conflicts();
    expect(clashes.filter((c) => c.table === "file_texts")).toEqual([]);
  });

  it("is read from the start once by a device that did not know the table", async () => {
    const { server, a, b } = await pair();
    readFile(a, "one", "/a/x");
    await sync(a, server);
    await sync(b, server);
    // As after an upgrade: the row was skipped, but the cursor moved past it.
    b.driver.exec("DELETE FROM file_texts");
    b.driver.exec("DELETE FROM sync_dirty WHERE tbl = 'file_texts'");
    b.driver.exec("DELETE FROM sync_meta WHERE key = 'tables'");

    expect(await b.engine.cursors()).toEqual({});
    await sync(b, server);

    expect(result(b)).toEqual({ source_blob: "one", path: null });
    expect(await b.engine.cursors()).not.toEqual({});
  });
});
