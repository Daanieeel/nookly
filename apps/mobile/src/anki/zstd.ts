import { Decompress } from "fzstd";

/// zstd data as the bytes it holds, at most `limit` of them. It is fed in small pieces and
/// counted as it grows, so a file that expands without end stops at the limit and not at the
/// phone's memory.
export function unzstd(data: Uint8Array, limit: number): Uint8Array {
  const chunks: Uint8Array[] = [];
  let total = 0;
  const stream = new Decompress((chunk) => {
    total += chunk.length;
    if (total > limit) throw new RangeError("too large");
    chunks.push(chunk);
  });
  const piece = 16 * 1024;
  for (let at = 0; at < data.length; at += piece) {
    stream.push(data.subarray(at, at + piece), at + piece >= data.length);
  }
  if (data.length === 0) stream.push(new Uint8Array(), true);
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}
