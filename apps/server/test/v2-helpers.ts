import { randomBytes } from "node:crypto";
import { type CborValue, decodeCbor, encodeCbor, isCborNumber } from "../src/v2/cbor.ts";
import {
  CLASS,
  type CellInput,
  LOG_OP,
  type LogEntryInput,
  OP,
  ROLE,
  encodeCell,
  encodeClock,
  encodeLogEntry,
  sha256,
} from "../src/v2/envelope.ts";
import { uuidBytes } from "../src/v2/service.ts";
import { DESKTOP, MemoryTokens, PASSWORD, type TestServer } from "./helpers.ts";

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type JsonBody = { [key: string]: Json };

/// A device of the encrypted sync, as raw requests: it builds envelopes with made up
/// ciphertext and signatures (the server opens and checks neither).
export class V2Device {
  readonly server: TestServer;
  readonly token: string;
  readonly userId: string;
  readonly deviceId = new Uint8Array(randomBytes(16));
  private counter = 0;

  constructor(server: TestServer, token: string, userId: string) {
    this.server = server;
    this.token = token;
    this.userId = userId;
  }

  /// A JSON request body.
  async request(path: string, body: JsonBody) {
    return fetch(`${this.server.baseUrl}${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async requestCbor(path: string, body: Uint8Array) {
    return fetch(`${this.server.baseUrl}${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.token}`, "content-type": "application/cbor" },
      body: new Blob([Buffer.from(body)]),
    });
  }

  /// `T` is what the test knows the route answers; the server's own tests pin it.
  async json<T extends object>(path: string, body: JsonBody): Promise<T> {
    const response = await this.request(path, body);
    const text = await response.text();
    if (!response.ok) throw new Error(`${path} answered ${response.status}: ${text}`);
    // SAFETY: the route's answer is the shape the caller names, checked by its assertions.
    return JSON.parse(text);
  }

  hello(datasets: Record<string, { seq: number; hash: string }> = {}) {
    return this.json<{
      capabilities: Record<string, number>;
      generation: string;
      serverTime: number;
      account: { e2ee: "on" | "off" };
      usage: { bytes: number };
      datasets: {
        dataset: string;
        role: string;
        epoch: number;
        seq: number;
        hash: string;
        logSeq: number;
        logHash: string;
        bytes: number;
        intact: boolean | null;
        deleted: boolean;
        notices: { kind: string; account: string }[];
      }[];
    }>("/v2/sync/hello", { datasets });
  }

  /// Creates a dataset owned by this device's account; returns its id.
  async create(kind: "personal" | "space" | "public" = "space", id = crypto.randomUUID()) {
    const entry = logEntry({
      dataset: uuidBytes(id),
      seq: 1,
      prevHash: new Uint8Array(32),
      op: LOG_OP.add,
      subject: uuidBytes(this.userId),
      role: ROLE.owner,
    });
    await this.json("/v2/datasets/create", {
      dataset: id,
      kind,
      entry: Buffer.from(entry).toString("base64"),
    });
    return id;
  }

  /// Appends a log entry right after the current head.
  async appendRaw(
    dataset: string,
    input: Omit<LogEntryInput, "dataset" | "seq" | "prevHash" | "signer" | "sig"> &
      Partial<LogEntryInput>,
  ) {
    const [state] = (await this.hello()).datasets.filter((d) => d.dataset === dataset);
    const entry = logEntry({
      dataset: uuidBytes(dataset),
      seq: (state?.logSeq ?? 0) + 1,
      prevHash: state ? Uint8Array.from(Buffer.from(state.logHash, "hex")) : new Uint8Array(32),
      ...input,
    });
    return this.request("/v2/datasets/log/append", {
      dataset,
      entry: Buffer.from(entry).toString("base64"),
    });
  }

  async add(dataset: string, member: V2Device, role: keyof typeof ROLE) {
    const response = await this.appendRaw(dataset, {
      op: LOG_OP.add,
      subject: uuidBytes(member.userId),
      role: ROLE[role],
    });
    if (!response.ok) throw new Error(`add answered ${response.status}: ${await response.text()}`);
  }

  /// A cell of `dataset` with a fresh clock; anything can be overridden.
  cell(dataset: string, overrides: Partial<CellInput> = {}): CellInput {
    this.counter += 1;
    return {
      dataset: uuidBytes(dataset),
      scopeId: new Uint8Array(16).fill(1),
      class: CLASS.content,
      op: OP.upsert,
      rid: new Uint8Array(randomBytes(16)),
      fid: new Uint8Array(randomBytes(16)),
      epoch: 0,
      kd: Uint8Array.of(0),
      clock: encodeClock(Date.now(), this.counter, this.deviceId),
      logSeq: 1,
      logHash: new Uint8Array(16),
      deviceId: this.deviceId,
      nonce: new Uint8Array(randomBytes(24)),
      ct: new Uint8Array(randomBytes(48)),
      sig: new Uint8Array(randomBytes(64)),
      ...overrides,
    };
  }

  /// Pushes cells (or raw envelopes) and answers the per change results.
  async push(cells: (CellInput | Uint8Array)[]) {
    const body = encodeCbor(cells.map((c) => (c instanceof Uint8Array ? c : encodeCell(c))));
    const response = await this.requestCbor("/v2/sync/push", body);
    const text = await response.text();
    if (!response.ok) throw new Error(`push answered ${response.status}: ${text}`);
    const answer: {
      results: { status: string; seq?: number; reason?: string }[];
      serverTime?: number;
    } = JSON.parse(text);
    return answer;
  }

  async pushOne(cell: CellInput | Uint8Array) {
    return (await this.push([cell])).results[0];
  }

  async pull(cursors: Record<string, number>) {
    const response = await this.request("/v2/sync/pull", { cursors });
    if (!response.ok) throw new Error(`pull answered ${response.status}: ${await response.text()}`);
    const value = fields(decodeCbor(new Uint8Array(await response.arrayBuffer())));
    const datasets = list(value.get("datasets")).map((item) => {
      const d = fields(item);
      return {
        dataset: uuidOf(bytes(d.get("dataset"))),
        cursor: num(d.get("cursor")),
        hash: Buffer.from(bytes(d.get("hash"))).toString("hex"),
        hasMore: d.get("hasMore") === true,
        records: list(d.get("records")).map((record) => {
          const [seq, author, receivedAt, envelope] = list(record);
          return {
            seq: num(seq),
            author: uuidOf(bytes(author)),
            receivedAt: num(receivedAt),
            envelope: bytes(envelope),
          };
        }),
      };
    });
    const removed = list(value.get("removed")).map((item) => {
      const r = fields(item);
      return { dataset: uuidOf(bytes(r.get("dataset"))), reason: String(r.get("reason")) };
    });
    return { datasets, removed, serverTime: num(value.get("serverTime")) };
  }
}

function fields(value: CborValue | undefined) {
  if (!(value instanceof Map)) throw new Error("expected a CBOR map");
  return value;
}
function list(value: CborValue | undefined) {
  if (!Array.isArray(value)) throw new Error("expected a CBOR list");
  return value;
}
function bytes(value: CborValue | undefined) {
  if (!(value instanceof Uint8Array)) throw new Error("expected CBOR bytes");
  return value;
}
function num(value: CborValue | undefined) {
  if (!isCborNumber(value)) throw new Error("expected a CBOR number");
  return value;
}

export const uuidOf = (bytes: Uint8Array) => {
  const h = Buffer.from(bytes).toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

export function logEntry(
  input: Partial<LogEntryInput> & Pick<LogEntryInput, "dataset" | "seq" | "prevHash" | "op">,
) {
  return encodeLogEntry({
    signer: new Uint8Array(32).fill(9),
    sig: new Uint8Array(64).fill(8),
    ...input,
  });
}

/// An account on the server and a v2 device of it.
export async function v2Account(server: TestServer, username: string) {
  const tokens = new MemoryTokens();
  const api = server.client(tokens);
  const user = await api.signUp({ username, password: PASSWORD }, DESKTOP);
  if (!tokens.token) throw new Error("no session token");
  return new V2Device(server, tokens.token, user.id);
}

export const ctHash = (ct: Uint8Array) => sha256(ct);
