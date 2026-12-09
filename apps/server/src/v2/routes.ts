import { z } from "zod";
import { HttpError, notFound } from "../errors.ts";
import { CborError, decodeCbor } from "./cbor.ts";
import { LIMITS } from "./service.ts";

/// The request bodies of `/v2`. Dataset ids travel in bodies, never in paths: paths are
/// logged, and no envelope field goes into a log.

const uuid = z.uuid();
const hash = z.string().regex(/^[0-9a-f]{64}$/i);
const base64 = (max: number) => z.base64().max(Math.ceil((max * 4) / 3) + 4);

export const helloRequest = z.object({
  /// The `(seq, hash)` the device last got per dataset, to check the server still has it.
  datasets: z
    .record(uuid, z.object({ seq: z.number().int().min(0), hash }))
    .refine((d) => Object.keys(d).length <= LIMITS.spacesPerAccount + 2)
    .default({}),
});
export const pullRequest = z.object({
  cursors: z
    .record(uuid, z.number().int().min(0))
    .refine((c) => Object.keys(c).length <= LIMITS.pullDatasets, {
      message: `At most ${LIMITS.pullDatasets} datasets per pull.`,
    }),
});
export const createRequest = z.object({
  dataset: uuid,
  kind: z.enum(["personal", "space", "public"]),
  /// The first log entry, base64: the creator as owner.
  entry: base64(4096),
});
export const appendRequest = z.object({ dataset: uuid, entry: base64(4096) });
export const readLogRequest = z.object({ dataset: uuid, after: z.number().int().min(0) });
export const releaseRequest = z.object({ dataset: uuid, rid: z.string().regex(/^[0-9a-f]{32}$/i) });

export const accountRequest = z.object({ state: z.literal("on") });

export const capabilities = (on: boolean) => (on ? { e2ee: 1 } : {});

const tooLarge = (message: string) => new HttpError(413, "too_large", message);

/// Reads a push body: a CBOR array of envelopes, each a byte string.
export function readPushBody(body: ArrayBuffer): Uint8Array[] {
  if (body.byteLength > LIMITS.pushBytes + 64 * 1024) throw tooLarge("The push is too large.");
  let value: unknown;
  try {
    value = decodeCbor(new Uint8Array(body));
  } catch (error) {
    if (error instanceof CborError) {
      throw new HttpError(400, "invalid_body", "The request body couldn't be read.");
    }
    throw error;
  }
  const notEnvelopes = new HttpError(400, "invalid_body", "A push is a list of envelopes.");
  if (!Array.isArray(value)) throw notEnvelopes;
  const envelopes: Uint8Array[] = [];
  for (const item of value) {
    if (!(item instanceof Uint8Array)) throw notEnvelopes;
    envelopes.push(item);
  }
  if (envelopes.length > LIMITS.pushChanges) {
    throw tooLarge(`At most ${LIMITS.pushChanges} changes per push.`);
  }
  if (envelopes.reduce((n, e) => n + e.length, 0) > LIMITS.pushBytes) {
    throw tooLarge("At most 8 MiB per push.");
  }
  return envelopes;
}

export const bytesOf = (value: string) => new Uint8Array(Buffer.from(value, "base64"));

/// Turns the `/v2` routes other than `hello` off while the server's `e2ee` is off: they
/// answer as a server without them would.
export function requireOn(on: boolean) {
  if (!on) throw notFound();
}
