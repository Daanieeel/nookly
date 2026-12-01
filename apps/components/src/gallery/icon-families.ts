import type { GlassIcon } from "@d_danieeel/glass-icons";
import * as arrows from "@d_danieeel/glass-icons/icons/arrows";
import * as calendar from "@d_danieeel/glass-icons/icons/calendar";
import * as core from "@d_danieeel/glass-icons/icons/core";
import * as devices from "@d_danieeel/glass-icons/icons/devices";
import * as documents from "@d_danieeel/glass-icons/icons/documents";
import * as editor from "@d_danieeel/glass-icons/icons/editor";
import * as interfaceIcons from "@d_danieeel/glass-icons/icons/interface";
import * as symbols from "@d_danieeel/glass-icons/icons/symbols";
import * as world from "@d_danieeel/glass-icons/icons/world";

export interface IconEntry {
  /** What the package exports it as. */
  name: string;
  Icon: GlassIcon;
}

export interface IconFamily {
  name: string;
  /** The file they are drawn in, from the repo root. */
  source: string;
  icons: IconEntry[];
}

function family(name: string, file: string, drawings: Record<string, GlassIcon>): IconFamily {
  return {
    name,
    source: `packages/glass-icons/src/icons/${file}.ts`,
    icons: Object.entries(drawings).map(([exported, Icon]) => ({ name: exported, Icon })),
  };
}

/// Every drawing of `@d_danieeel/glass-icons`, by the file it is in. A test checks that none
/// is missing.
export const ICON_FAMILIES: IconFamily[] = [
  family("Sidebar and titlebar", "core", core),
  family("Arrows", "arrows", arrows),
  family("Calendar", "calendar", calendar),
  family("Devices", "devices", devices),
  family("Documents", "documents", documents),
  family("Editor", "editor", editor),
  family("Interface", "interface", interfaceIcons),
  family("Symbols", "symbols", symbols),
  family("World", "world", world),
];
