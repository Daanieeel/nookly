/// Writes `src/ui/generated/glass-icons.tsx` from the desktop's icon list. Run it with
/// `bun run glass-icons` in `apps/mobile` after that list changes.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generate } from "./glass-icons.ts";

const root = join(import.meta.dirname, "..");
const desktop = join(root, "..", "..", "packages", "frontend", "src", "components", "icons.tsx");

writeFileSync(
  join(root, "src", "ui", "generated", "glass-icons.tsx"),
  generate(readFileSync(desktop, "utf8")),
);
