import { describe, expect, it } from "vitest";
import { SyncEngine } from "./engine.ts";
import { MemoryServer } from "./testing/memory-server.ts";
import { NodeSqliteDriver } from "./testing/node-driver.ts";

/// The personal overlay (pins, hidden pages, the order of Spaces and modules) syncs
/// next to the old columns, so devices on this release and the one before see the
/// same pins, and nothing echoes back and forth.

const OVERLAY = ["user_entity_state", "user_space_state", "user_module_state"];
const TIME = "2026-12-09T09:00:00.000000000+00:00";
let ids = 0;

/// A device. `older` is one on the release before the overlay: it has no overlay
/// triggers and leaves overlay records it pulls aside, as an unknown table.
function device(older = false) {
  const driver = new NodeSqliteDriver();
  if (older)
    for (const { name } of driver.rows(
      "SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'overlay_%'",
    ))
      driver.exec(`DROP TRIGGER ${String(name)}`);
  const engine = new SyncEngine({
    driver,
    now: () => Date.parse("2026-12-09T10:00:00Z"),
    newId: () => `00000000-0000-4000-a000-${String(++ids).padStart(12, "0")}`,
  });
  return { driver, engine, older };
}
type Device = ReturnType<typeof device>;

async function sync(d: Device, server: MemoryServer) {
  for (const step of ["pull", "push", "pull"] as const) {
    if (step === "pull") {
      const { datasets } = server.pull({ cursors: await d.engine.cursors() });
      await d.engine.apply(
        d.older
          ? datasets.map((x) => ({
              ...x,
              records: x.records.filter((r) => !OVERLAY.includes(r.table)),
            }))
          : datasets,
      );
    } else {
      const planned = await d.engine.collect();
      const { results } = server.push({ changes: planned.map((p) => p.change) });
      await d.engine.acknowledge(planned, results);
    }
  }
}

const pin = (d: Device) =>
  d.driver.rows(
    "SELECT e.pinned AS page, o.pinned AS overlay FROM entities e LEFT JOIN user_entity_state o ON o.entity_id = e.id WHERE e.id = 'e1'",
  )[0];

async function start(other: Device) {
  const server = new MemoryServer();
  const a = device();
  await a.engine.enable();
  await other.engine.enable();
  a.driver.exec(
    "INSERT INTO spaces (id, name, color, created_at, updated_at) VALUES ('s1', 'Uni', 'blue', ?, ?)",
    TIME,
    TIME,
  );
  a.driver.exec(
    "INSERT INTO entities (id, space_id, type, title, created_at, updated_at, key_prefix, key_number) VALUES ('e1', 's1', 'note', 'Diary', ?, ?, 'NOT', 1)",
    TIME,
    TIME,
  );
  await sync(a, server);
  await sync(other, server);
  return { server, a, b: other };
}

describe("the personal overlay", () => {
  it("brings a pin to another device in both places, with nothing left to send", async () => {
    const { server, a, b } = await start(device());
    a.driver.exec("UPDATE entities SET pinned = 1 WHERE id = 'e1'");
    await sync(a, server);
    await sync(b, server);
    expect(pin(b)).toEqual({ page: 1, overlay: 1 });
    expect(await b.engine.collect()).toEqual([]);
    expect(await a.engine.collect()).toEqual([]);
  });

  it("shows a pin made on this release to a device on the release before", async () => {
    const { server, a, b } = await start(device(true));
    a.driver.exec("UPDATE entities SET pinned = 1 WHERE id = 'e1'");
    await sync(a, server);
    await sync(b, server);
    expect(b.driver.rows("SELECT pinned FROM entities WHERE id = 'e1'")).toEqual([{ pinned: 1 }]);
  });

  it("takes an unpin from a device on the release before into the overlay", async () => {
    const { server, a, b } = await start(device(true));
    a.driver.exec("UPDATE entities SET pinned = 1 WHERE id = 'e1'");
    await sync(a, server);
    await sync(b, server);
    b.driver.exec("UPDATE entities SET pinned = 0 WHERE id = 'e1'");
    await sync(b, server);
    await sync(a, server);
    expect(pin(a)).toEqual({ page: 0, overlay: 0 });
    // The overlay went up once; a second round has nothing more to say.
    await sync(a, server);
    expect(await a.engine.collect()).toEqual([]);
    expect(pin(a)).toEqual({ page: 0, overlay: 0 });
  });

  it("brings the order of Spaces to another device", async () => {
    const { server, a, b } = await start(device());
    a.driver.exec("UPDATE spaces SET position = 3 WHERE id = 's1'");
    await sync(a, server);
    await sync(b, server);
    expect(
      b.driver.rows(
        "SELECT s.position AS space, o.position AS overlay FROM spaces s JOIN user_space_state o ON o.space_id = s.id",
      ),
    ).toEqual([{ space: 3, overlay: 3 }]);
    expect(await b.engine.collect()).toEqual([]);
  });
});
