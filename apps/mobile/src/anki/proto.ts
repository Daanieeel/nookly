/// The two protocol buffer messages the newest Anki packages hold (the media list, and a note
/// type's kind), read by hand: they are small enough not to need a library.

export type Wire = { kind: "varint"; value: number } | { kind: "bytes"; bytes: Uint8Array };

function varint(bytes: Uint8Array, at: { i: number }): number | null {
  let value = 0;
  for (let shift = 0; shift <= 63; shift += 7) {
    const byte = bytes[at.i];
    if (byte === undefined) return null;
    at.i += 1;
    // Multiplied, not shifted: a number past 31 bits would wrap.
    value += (byte & 0x7f) * 2 ** shift;
    if ((byte & 0x80) === 0) return value;
  }
  return null;
}

/// The fields of a message that are numbers or byte strings, in order.
export function protoFields(bytes: Uint8Array): { field: number; wire: Wire }[] {
  const fields: { field: number; wire: Wire }[] = [];
  const at = { i: 0 };
  while (at.i < bytes.length) {
    const tag = varint(bytes, at);
    if (tag === null) break;
    const field = Math.floor(tag / 8);
    const type = tag % 8;
    if (type === 0) {
      const value = varint(bytes, at);
      if (value === null) break;
      fields.push({ field, wire: { kind: "varint", value } });
    } else if (type === 2) {
      const length = varint(bytes, at);
      if (length === null || at.i + length > bytes.length) break;
      fields.push({ field, wire: { kind: "bytes", bytes: bytes.subarray(at.i, at.i + length) } });
      at.i += length;
    } else if (type === 1) {
      at.i += 8;
    } else if (type === 5) {
      at.i += 4;
    } else {
      break;
    }
  }
  return fields;
}

/// The media of a newest package: each name, with the name of the zip entry that holds it
/// (its position in the list, unless the entry says otherwise).
export function mediaOfProto(bytes: Uint8Array): [name: string, entry: string][] {
  const decoder = new TextDecoder();
  const entries = protoFields(bytes).flatMap(({ field, wire }) =>
    field === 1 && wire.kind === "bytes" ? [wire.bytes] : [],
  );
  return entries.flatMap((entry, index): [string, string][] => {
    let name: string | null = null;
    let entryName = String(index);
    for (const { field, wire } of protoFields(entry)) {
      if (field === 1 && wire.kind === "bytes") name = decoder.decode(wire.bytes);
      else if (field === 255 && wire.kind === "varint") entryName = String(wire.value);
    }
    return name === null ? [] : [[name, entryName]];
  });
}

/// Whether a note type's config says it is a cloze deletion (its first field is 1).
export function isClozeConfig(config: Uint8Array): boolean {
  return protoFields(config).some(
    ({ field, wire }) => field === 1 && wire.kind === "varint" && wire.value === 1,
  );
}
