import type { GlassIcon } from "@nookly/glass-icons";
import * as arrows from "@nookly/glass-icons/icons/arrows";
import * as brands from "@nookly/glass-icons/icons/brands";
import * as calendar from "@nookly/glass-icons/icons/calendar";
import * as core from "@nookly/glass-icons/icons/core";
import * as devices from "@nookly/glass-icons/icons/devices";
import * as documents from "@nookly/glass-icons/icons/documents";
import * as editor from "@nookly/glass-icons/icons/editor";
import * as interfaceIcons from "@nookly/glass-icons/icons/interface";
import * as symbols from "@nookly/glass-icons/icons/symbols";
import * as world from "@nookly/glass-icons/icons/world";

export interface IconEntry {
  /** What the package exports it as. */
  name: string;
  Icon: GlassIcon;
}

export interface IconFamily {
  name: string;
  /** The import path of the file they are drawn in. */
  source: string;
  icons: IconEntry[];
}

function family(name: string, file: string, drawings: Record<string, GlassIcon>): IconFamily {
  return {
    name,
    source: `@nookly/glass-icons/icons/${file}`,
    icons: Object.entries(drawings).map(([exported, Icon]) => ({ name: exported, Icon })),
  };
}

/// Every drawing of `@nookly/glass-icons`, by the file it is in. A test checks that none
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
  family("Brands", "brands", brands),
];
