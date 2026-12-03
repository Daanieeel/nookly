import * as arrows from "@nookly/duotone-icons/icons/arrows";
import * as brands from "@nookly/duotone-icons/icons/brands";
import * as calendar from "@nookly/duotone-icons/icons/calendar";
import * as core from "@nookly/duotone-icons/icons/core";
import * as devices from "@nookly/duotone-icons/icons/devices";
import * as documents from "@nookly/duotone-icons/icons/documents";
import * as editor from "@nookly/duotone-icons/icons/editor";
import * as interfaceIcons from "@nookly/duotone-icons/icons/interface";
import * as symbols from "@nookly/duotone-icons/icons/symbols";
import * as world from "@nookly/duotone-icons/icons/world";
import { type Families, countIcons } from "./families";

export const DUOTONE_FAMILIES: Families = {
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

export const DUOTONE_ICON_COUNT = countIcons(DUOTONE_FAMILIES);
