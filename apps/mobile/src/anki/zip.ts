import { Inflate, Zip, ZipDeflate, ZipPassThrough } from "fflate";

/// Where the bytes of a package are: read from any offset, so a package of a gigabyte never
/// has to be in memory whole.
export interface ByteSource {
  size: number;
  read(offset: number, length: number): Promise<Uint8Array>;
}

export const memorySource = (bytes: Uint8Array): ByteSource => ({
  size: bytes.length,
  read: async (offset, length) => bytes.subarray(offset, offset + length),
});

export class ZipError extends Error {}

export interface ZipEntry {
  name: string;
  /// 0 stored, 8 deflated.
  method: number;
  compressed: number;
  size: number;
  /// Where its local header starts.
  offset: number;
}

const END = 0x06054b50;
const END64 = 0x06064b50;
const LOCATOR64 = 0x07064b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const MAX32 = 0xffffffff;

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/// The entries of a zip file, read from its directory at the end.
export async function readZip(source: ByteSource): Promise<Map<string, ZipEntry>> {
  const tailSize = Math.min(source.size, 22 + 0xffff);
  const tail = await source.read(source.size - tailSize, tailSize);
  const tailView = view(tail);
  let end = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tailView.getUint32(i, true) === END) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new ZipError("it is not a zip file");
  let count = tailView.getUint16(end + 10, true);
  let directorySize = tailView.getUint32(end + 12, true);
  let directoryOffset = tailView.getUint32(end + 16, true);
  if (count === 0xffff || directorySize === MAX32 || directoryOffset === MAX32) {
    // ZIP64: the real numbers are in a record the locator right before the end points to.
    if (end < 20 || tailView.getUint32(end - 20, true) !== LOCATOR64) {
      throw new ZipError("its directory is not readable");
    }
    const at = Number(tailView.getBigUint64(end - 20 + 8, true));
    const record = await source.read(at, 56);
    const recordView = view(record);
    if (record.length < 56 || recordView.getUint32(0, true) !== END64) {
      throw new ZipError("its directory is not readable");
    }
    count = Number(recordView.getBigUint64(32, true));
    directorySize = Number(recordView.getBigUint64(40, true));
    directoryOffset = Number(recordView.getBigUint64(48, true));
  }
  if (directoryOffset + directorySize > source.size) {
    throw new ZipError("its directory is not readable");
  }
  const directory = await source.read(directoryOffset, directorySize);
  const directoryView = view(directory);
  const decoder = new TextDecoder();
  const entries = new Map<string, ZipEntry>();
  let at = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > directory.length || directoryView.getUint32(at, true) !== CENTRAL) {
      throw new ZipError("its directory is damaged");
    }
    const nameLength = directoryView.getUint16(at + 28, true);
    const extraLength = directoryView.getUint16(at + 30, true);
    const commentLength = directoryView.getUint16(at + 32, true);
    const entry: ZipEntry = {
      name: decoder.decode(directory.subarray(at + 46, at + 46 + nameLength)),
      method: directoryView.getUint16(at + 10, true),
      compressed: directoryView.getUint32(at + 20, true),
      size: directoryView.getUint32(at + 24, true),
      offset: directoryView.getUint32(at + 42, true),
    };
    // ZIP64 sizes and offsets that did not fit are in the extra field, in this order.
    let extra = at + 46 + nameLength;
    const extraEnd = extra + extraLength;
    while (extra + 4 <= extraEnd) {
      const id = directoryView.getUint16(extra, true);
      const length = directoryView.getUint16(extra + 2, true);
      if (id === 1) {
        let field = extra + 4;
        const next = () => {
          const value = Number(directoryView.getBigUint64(field, true));
          field += 8;
          return value;
        };
        if (entry.size === MAX32) entry.size = next();
        if (entry.compressed === MAX32) entry.compressed = next();
        if (entry.offset === MAX32) entry.offset = next();
      }
      extra += 4 + length;
    }
    entries.set(entry.name, entry);
    at += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/// The bytes of one entry as stored (undecompressed when it is deflated), at most `limit` of
/// the decompressed size.
export async function readEntry(
  source: ByteSource,
  entry: ZipEntry,
  limit: number,
): Promise<Uint8Array> {
  if (entry.size > limit) throw new ZipError(`${entry.name} is too large`);
  if (entry.method !== 0 && entry.method !== 8) {
    throw new ZipError(`${entry.name} uses a compression this version does not read`);
  }
  const header = await source.read(entry.offset, 30);
  const headerView = view(header);
  if (header.length < 30 || headerView.getUint32(0, true) !== LOCAL) {
    throw new ZipError(`${entry.name} is damaged`);
  }
  const start = entry.offset + 30 + headerView.getUint16(26, true) + headerView.getUint16(28, true);
  const data = await source.read(start, entry.compressed);
  if (data.length !== entry.compressed) throw new ZipError(`${entry.name} is cut short`);
  if (entry.method === 0) return data;
  return inflateTo(data, entry);
}

/// Deflated data as the bytes of an entry. They are counted as they come, so an entry that
/// holds more than its directory says stops there and not at the phone's memory.
function inflateTo(data: Uint8Array, entry: ZipEntry): Uint8Array {
  const out = new Uint8Array(entry.size);
  let total = 0;
  try {
    const stream = new Inflate((chunk) => {
      if (total + chunk.length > entry.size) throw new ZipError(`${entry.name} is damaged`);
      out.set(chunk, total);
      total += chunk.length;
    });
    const piece = 16 * 1024;
    for (let at = 0; at < data.length; at += piece) {
      stream.push(data.subarray(at, at + piece), at + piece >= data.length);
    }
  } catch (error) {
    if (error instanceof ZipError) throw error;
    throw new ZipError(`${entry.name} is damaged`);
  }
  if (total !== entry.size) throw new ZipError(`${entry.name} is damaged`);
  return out;
}

// --- writing --------------------------------------------------------------------------

/// A file being written, one piece at a time.
export interface ByteSink {
  write(chunk: Uint8Array): Promise<void>;
}

export interface NewEntry {
  name: string;
  /// Pictures and sounds are compressed already.
  stored: boolean;
  chunks: AsyncIterable<Uint8Array>;
}

/// Writes a zip file as the entries come, so nothing is held but one piece at a time.
export async function writeZip(sink: ByteSink, entries: AsyncIterable<NewEntry>): Promise<void> {
  const out: Uint8Array[] = [];
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    out.push(chunk);
  });
  const flush = async () => {
    for (const chunk of out.splice(0)) await sink.write(chunk);
  };
  for await (const entry of entries) {
    const file = entry.stored ? new ZipPassThrough(entry.name) : new ZipDeflate(entry.name);
    zip.add(file);
    for await (const chunk of entry.chunks) {
      file.push(chunk);
      await flush();
    }
    file.push(new Uint8Array(), true);
    await flush();
  }
  zip.end();
  await flush();
}
