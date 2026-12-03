import type { ComponentType } from "react";

/// Every icon pack here is sorted into the same ten families, named as the packages export
/// them by `icons/<family>`.
export const FAMILY_IDS = [
  "core",
  "arrows",
  "calendar",
  "devices",
  "documents",
  "editor",
  "interface",
  "symbols",
  "world",
  "brands",
] as const;

export type FamilyId = (typeof FAMILY_IDS)[number];

type Drawings = Record<string, ComponentType<{ size?: number }>>;

/// A pack's drawings by the family they are exported in. A plain module, so the pages can
/// count the icons while the browser draws them.
export type Families = Record<FamilyId, Drawings>;

export const countIcons = (families: Families) =>
  FAMILY_IDS.reduce((total, id) => total + Object.keys(families[id]).length, 0);
