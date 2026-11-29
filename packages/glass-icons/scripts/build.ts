// Builds the publishable package into dist/: compiled files, type declarations and a manifest
// of its own. Run with `bun run build`, then publish from dist/.
import { cpSync, rmSync } from "node:fs";
import { join } from "node:path";
import { $ } from "bun";

const root = join(import.meta.dir, "..");
const dist = join(root, "dist");

rmSync(dist, { recursive: true, force: true });
await $`tsc -p tsconfig.build.json`.cwd(root);

const source = await Bun.file(join(root, "package.json")).json();
// The source manifest is private and points at src/, so only dist/ can ever be published.
const manifest = {
  name: source.name,
  version: source.version,
  description: source.description,
  keywords: source.keywords,
  license: source.license,
  type: source.type,
  sideEffects: false,
  exports: { ".": { types: "./index.d.ts", default: "./index.js" } },
  peerDependencies: source.peerDependencies,
  publishConfig: { access: "public" },
};
await Bun.write(join(dist, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);

cpSync(join(root, "README.md"), join(dist, "README.md"));
cpSync(join(root, "..", "..", "LICENSE"), join(dist, "LICENSE"));
