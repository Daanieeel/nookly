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
import { type Families, countIcons } from "./families";

export const GLASS_FAMILIES: Families = {
  core,
  arrows,
  calendar,
  devices,
  documents,
  editor,
  interface: interfaceIcons,
  symbols,
  world,
  brands,
};

export const GLASS_ICON_COUNT = countIcons(GLASS_FAMILIES);
