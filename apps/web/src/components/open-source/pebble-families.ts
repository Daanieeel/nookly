import * as arrows from "@nookly/pebble-icons/icons/arrows";
import * as brands from "@nookly/pebble-icons/icons/brands";
import * as calendar from "@nookly/pebble-icons/icons/calendar";
import * as core from "@nookly/pebble-icons/icons/core";
import * as devices from "@nookly/pebble-icons/icons/devices";
import * as documents from "@nookly/pebble-icons/icons/documents";
import * as editor from "@nookly/pebble-icons/icons/editor";
import * as interfaceIcons from "@nookly/pebble-icons/icons/interface";
import * as symbols from "@nookly/pebble-icons/icons/symbols";
import * as world from "@nookly/pebble-icons/icons/world";
import { type Families, countIcons } from "./families";

export const PEBBLE_FAMILIES: Families = {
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

export const PEBBLE_ICON_COUNT = countIcons(PEBBLE_FAMILIES);
