import { createHash } from "node:crypto";
import * as Crypto from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { sha256Of } from "./files.ts";

// The stand in's own, kept before any test replaces them.
const { bytes, bytesSync } = File.prototype;

beforeEach(() => {
  // The phone hashes in its native code; under Node, Node's own SHA-256 stands in for it.
  jest.spyOn(File.prototype, "digest").mockImplementation(async function (this: File) {
    return createHash("sha256").update(bytesSync.call(this)).digest("hex");
  });
});
afterEach(() => jest.restoreAllMocks());

describe("hashing a file on the phone", () => {
  it("is done natively, without reading the file into memory", async () => {
    const file = new File(Paths.cache, "large.bin");
    file.writeSync(new Uint8Array([1, 2, 3, 4]));
    const read = jest.spyOn(File.prototype, "bytes").mockImplementation(bytes);
    const readSync = jest.spyOn(File.prototype, "bytesSync").mockImplementation(bytesSync);
    const digest = jest.spyOn(Crypto, "digest");

    const sha = await sha256Of(file);

    expect(sha).toBe(
      createHash("sha256")
        .update(new Uint8Array([1, 2, 3, 4]))
        .digest("hex"),
    );
    expect(File.prototype.digest).toHaveBeenCalledWith("SHA-256");
    expect(read).not.toHaveBeenCalled();
    expect(readSync).not.toHaveBeenCalled();
    expect(digest).not.toHaveBeenCalled();
  });
});
