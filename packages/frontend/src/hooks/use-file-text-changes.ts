import { listen } from "@tauri-apps/api/event";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { ignoreError } from "#/lib/log.ts";
import { qk } from "#/lib/query-keys.ts";

/// Matches `TEXT_CHANGED_EVENT` in `src-tauri/src/commands/reader.rs`.
export const FILE_TEXT_CHANGED_EVENT = "files:text-changed";

/// How often, at most, the screen follows a long run of reading.
const EVERY_MS = 300;

/// Keeps the Files on screen, and searches in them, up to date while text is read in the
/// background. Reading hundreds of Files reports each one, so the screen follows at a
/// steady pace instead of after every one.
export function useFileTextChanges() {
  const queryClient = useQueryClient();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unlistenPromise = listen(FILE_TEXT_CHANGED_EVENT, () => {
      timer ??= setTimeout(() => {
        timer = undefined;
        for (const queryKey of [qk.files.root, qk.files.byIdRoot, qk.searchRoot]) {
          void queryClient.invalidateQueries({ queryKey });
        }
      }, EVERY_MS);
    });
    return () => {
      clearTimeout(timer);
      void unlistenPromise
        .then((unlisten) => unlisten())
        .catch(ignoreError("stopping to follow file reading"));
    };
  }, [queryClient]);
}
