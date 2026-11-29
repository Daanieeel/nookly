import type { CanRead } from "@nookly/shared/data";
import type { TestData } from "./render.tsx";

/// What an iPhone reads: everything but Office documents.
export const canRead: CanRead = (kind) => kind !== "office";

/// A test phone that can read files, counting how often it is asked to. A locked file
/// opens with the password "secret"; `unlocked` lists the Files opened with it.
export function readingData(data: TestData) {
  let woken = 0;
  const unlocked: string[] = [];
  const unlock = async (id: string, password: string) => {
    if (password !== "secret") return false;
    unlocked.push(id);
    return true;
  };
  return Object.assign(data, {
    textReader: { canRead, wake: () => void woken++, unlock },
    woken: () => woken,
    unlocked,
  });
}
