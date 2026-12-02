import * as arrows from "@nookly/glass-icons/icons/arrows";
import * as calendar from "@nookly/glass-icons/icons/calendar";
import * as core from "@nookly/glass-icons/icons/core";
import * as devices from "@nookly/glass-icons/icons/devices";
import * as documents from "@nookly/glass-icons/icons/documents";
import * as editor from "@nookly/glass-icons/icons/editor";
import * as interfaceIcons from "@nookly/glass-icons/icons/interface";
import * as symbols from "@nookly/glass-icons/icons/symbols";
import * as world from "@nookly/glass-icons/icons/world";

/// Every drawing of the package, by the family it is exported in. A plain module, so the
/// pages can count the icons while the browser draws them.
export const GLASS_FAMILIES = [
  { id: "core", drawings: core },
  { id: "arrows", drawings: arrows },
  { id: "calendar", drawings: calendar },
  { id: "devices", drawings: devices },
  { id: "documents", drawings: documents },
  { id: "editor", drawings: editor },
  { id: "interface", drawings: interfaceIcons },
  { id: "symbols", drawings: symbols },
  { id: "world", drawings: world },
] as const;

export const GLASS_ICON_COUNT = GLASS_FAMILIES.reduce(
  (total, family) => total + Object.keys(family.drawings).length,
  0,
);
