import {
  type DisplayHotkeyChord,
  formatForDisplay,
  isModifierKey,
  normalizeHotkey,
  normalizeKeyName,
  parseHotkey,
  parseKeyboardEvent,
  validateHotkey,
} from "@tanstack/hotkeys";
import { HOTKEYS } from "./hotkeys.ts";
import { IS_MAC } from "./platform.ts";
import { logger } from "#/lib/log.ts";

/// What every rebindable shortcut is called, where it is active, and the rules for
/// resolving the keys the user chose. Pure: the settings and React side lives in
/// `hooks/use-shortcut.ts`. See docs/development/settings.md.

export type ShortcutName = keyof typeof HOTKEYS;

/// Where a shortcut is active. `global` is everywhere, so it overlaps every scope;
/// two shortcuts on one key are only a clash when their scopes overlap.
export type ShortcutScope =
  | "global"
  | "lists"
  | "calendar"
  | "task"
  | "deck"
  | "study"
  | "pdf"
  | "page"
  | "editor";

/// The sections a rebindable shortcut sits under. Each is a page of its own under Shortcuts
/// in Settings, so a new section is a new page without any other change.
export const SHORTCUT_SECTIONS = [
  "Navigation",
  "Tabs",
  "Create",
  "Calendar",
  "Tasks",
  "Study",
] as const;

/// Every page under Shortcuts: the sections above, and pages that only list fixed keys.
/// The page itself (`General`) lists the keys that work everywhere.
export const SHORTCUT_PAGES = [...SHORTCUT_SECTIONS, "Editor", "Files"] as const;
export type ShortcutPage = (typeof SHORTCUT_PAGES)[number];

export interface ShortcutMeta {
  title: string;
  description: string;
  /// Other words someone might search for.
  synonyms: string[];
  /// One of `SHORTCUT_SECTIONS`.
  section: (typeof SHORTCUT_SECTIONS)[number];
  scopes: ShortcutScope[];
}

const GLOBAL: ShortcutScope[] = ["global"];
const EDITOR: ShortcutScope[] = ["editor"];

/// Every entry of `HOTKEYS` must be described here; the type and a test enforce it.
export const SHORTCUT_META = {
  search: {
    title: "Search",
    description: "Open search across everything in Nookly.",
    synonyms: ["find", "palette", "spotlight", "look up"],
    section: "Navigation",
    scopes: GLOBAL,
  },
  quickSwitcher: {
    title: "Quick open",
    description: "Jump to a recent or pinned item by name.",
    synonyms: ["switcher", "go to", "open file", "recent", "jump"],
    section: "Navigation",
    scopes: GLOBAL,
  },
  commands: {
    title: "Commands",
    description: "Open the list of commands you can run.",
    synonyms: ["command palette", "actions", "run", "menu"],
    section: "Navigation",
    scopes: GLOBAL,
  },
  settings: {
    title: "Settings",
    description: "Open or close this dialog.",
    synonyms: ["preferences", "options", "configuration", "config"],
    section: "Navigation",
    scopes: GLOBAL,
  },
  filter: {
    title: "Filter",
    description: "Open the filter menu on a list.",
    synonyms: ["narrow", "refine", "where", "view options"],
    section: "Navigation",
    scopes: GLOBAL,
  },
  findInPage: {
    title: "Find in page",
    description: "Search the page you are writing in, with replace.",
    synonyms: ["search", "replace", "find and replace", "cmd f", "look up"],
    section: "Navigation",
    scopes: ["page"],
  },
  toggleSidebar: {
    title: "Collapse or expand the sidebar",
    description: "Hide or show the sidebar on the left.",
    synonyms: ["left sidebar", "navigation", "hide", "show", "toggle"],
    section: "Navigation",
    scopes: GLOBAL,
  },
  toggleDetailSidebar: {
    title: "Collapse or expand the details sidebar",
    description: "Hide or show the sidebar with properties and relationships on the right.",
    synonyms: ["right sidebar", "properties", "inspector", "hide", "show", "toggle"],
    section: "Navigation",
    scopes: GLOBAL,
  },
  back: {
    title: "Go back",
    description: "Return to the previous view.",
    synonyms: ["history", "previous page", "undo navigation", "browser back"],
    section: "Navigation",
    scopes: GLOBAL,
  },
  forward: {
    title: "Go forward",
    description: "Move on to the next view in your history.",
    synonyms: ["history", "next page", "browser forward"],
    section: "Navigation",
    scopes: GLOBAL,
  },
  backArrow: {
    title: "Go back (arrow)",
    description: "A second way to go back. Does nothing while you type in a field.",
    synonyms: ["history", "previous page", "alternative", "browser back"],
    section: "Navigation",
    scopes: GLOBAL,
  },
  forwardArrow: {
    title: "Go forward (arrow)",
    description: "A second way to go forward. Does nothing while you type in a field.",
    synonyms: ["history", "next page", "alternative", "browser forward"],
    section: "Navigation",
    scopes: GLOBAL,
  },
  newTab: {
    title: "New tab",
    description: "Open a new tab.",
    synonyms: ["add tab", "open tab", "create tab"],
    section: "Tabs",
    scopes: GLOBAL,
  },
  closeTab: {
    title: "Close tab",
    description: "Close the current tab.",
    synonyms: ["remove tab", "quit tab"],
    section: "Tabs",
    scopes: GLOBAL,
  },
  closeOtherTabs: {
    title: "Close other tabs",
    description: "Close every tab except the current one. Pinned tabs stay.",
    synonyms: ["remove tabs", "keep only this tab"],
    section: "Tabs",
    scopes: GLOBAL,
  },
  nextTab: {
    title: "Next tab",
    description: "Switch to the tab on the right.",
    synonyms: ["cycle tabs", "switch tab", "tab forward"],
    section: "Tabs",
    scopes: GLOBAL,
  },
  previousTab: {
    title: "Previous tab",
    description: "Switch to the tab on the left.",
    synonyms: ["cycle tabs", "switch tab", "tab back"],
    section: "Tabs",
    scopes: GLOBAL,
  },
  nextTabAlt: {
    title: "Next tab (alternative)",
    description: "A second way to switch to the tab on the right.",
    synonyms: ["cycle tabs", "switch tab", "tab forward", "alternative"],
    section: "Tabs",
    scopes: GLOBAL,
  },
  previousTabAlt: {
    title: "Previous tab (alternative)",
    description: "A second way to switch to the tab on the left.",
    synonyms: ["cycle tabs", "switch tab", "tab back", "alternative"],
    section: "Tabs",
    scopes: GLOBAL,
  },
  previousSpace: {
    title: "Previous Space",
    description: "Switch the sidebar to the Space before this one.",
    synonyms: ["switch space", "cycle spaces", "space up", "workspace"],
    section: "Navigation",
    scopes: GLOBAL,
  },
  nextSpace: {
    title: "Next Space",
    description: "Switch the sidebar to the Space after this one.",
    synonyms: ["switch space", "cycle spaces", "space down", "workspace"],
    section: "Navigation",
    scopes: GLOBAL,
  },
  splitRight: {
    title: "Split right",
    description: "Open the current tab again in a group on the right, side by side.",
    synonyms: ["split view", "side by side", "two panes", "editor group"],
    section: "Tabs",
    scopes: GLOBAL,
  },
  splitLeft: {
    title: "Split left",
    description: "Open the current tab again in a group on the left, side by side.",
    synonyms: ["split view", "side by side", "two panes", "editor group"],
    section: "Tabs",
    scopes: GLOBAL,
  },
  focusLeftGroup: {
    title: "Focus the left group",
    description: "Move to the tabs on the left while the view is split.",
    synonyms: ["split view", "pane", "editor group", "left side"],
    section: "Tabs",
    scopes: GLOBAL,
  },
  focusRightGroup: {
    title: "Focus the right group",
    description: "Move to the tabs on the right while the view is split.",
    synonyms: ["split view", "pane", "editor group", "right side"],
    section: "Tabs",
    scopes: GLOBAL,
  },
  toggleGroupZoom: {
    title: "Zoom the focused group",
    description: "Hide the other group so this one fills the page, or show both again.",
    synonyms: ["split view", "pane", "editor group", "maximize", "fullscreen", "focus"],
    section: "Tabs",
    scopes: GLOBAL,
  },
  quickJot: {
    title: "Quick jot",
    description: "Jot a thought down from anywhere. Refine it into a note later.",
    synonyms: ["capture", "new jot", "inbox", "scratch", "quick note"],
    section: "Create",
    scopes: GLOBAL,
  },
  quickJotSession: {
    title: "Jot for the current session",
    description:
      "Open the jot of the session happening now, creating it first. Shows an error when no session is running.",
    synonyms: ["capture", "session jot", "lecture", "class notes", "current session"],
    section: "Create",
    scopes: GLOBAL,
  },
  newTask: {
    title: "New task",
    description: "Open the New task dialog from anywhere, in the Space you are working in.",
    synonyms: ["create task", "add task", "todo", "to do"],
    section: "Create",
    scopes: GLOBAL,
  },
  quickAssignment: {
    title: "Quick assignment",
    description:
      "Open the New assignment dialog from anywhere. During a session it starts in that session's course and links the assignment to the session.",
    synonyms: ["new assignment", "create assignment", "homework", "exercise sheet", "session"],
    section: "Create",
    scopes: GLOBAL,
  },
  import: {
    title: "Import",
    description:
      "Open the import dialog. Inside a text field it stays with the editor, where it makes text italic.",
    synonyms: ["import page", "open file", "load", "nookly file", "bring in"],
    section: "Create",
    scopes: GLOBAL,
  },
  create: {
    title: "Create",
    description: "Create a new item in the list or calendar you are on.",
    synonyms: ["new", "add", "new item", "linear"],
    section: "Create",
    scopes: ["lists", "calendar"],
  },
  newItem: {
    title: "Create (alternative)",
    description: "A second way to create a new item in the list or calendar you are on.",
    synonyms: ["new", "add", "new item", "alternative"],
    section: "Create",
    scopes: ["lists", "calendar"],
  },
  today: {
    title: "Go to today",
    description: "Jump the calendar to today.",
    synonyms: ["now", "current date", "calendar"],
    section: "Calendar",
    scopes: ["calendar"],
  },
  previousPeriod: {
    title: "Previous period",
    description: "Move the calendar back by a day, week or month, depending on the view.",
    synonyms: ["earlier", "back", "last week", "last month", "calendar"],
    section: "Calendar",
    scopes: ["calendar"],
  },
  nextPeriod: {
    title: "Next period",
    description: "Move the calendar forward by a day, week or month, depending on the view.",
    synonyms: ["later", "forward", "next week", "next month", "calendar"],
    section: "Calendar",
    scopes: ["calendar"],
  },
  viewDay: {
    title: "Day view",
    description: "Show the calendar as a single day.",
    synonyms: ["calendar view", "switch view", "one day"],
    section: "Calendar",
    scopes: ["calendar"],
  },
  viewWorkWeek: {
    title: "Work week view",
    description: "Show the calendar as a work week, Monday to Friday.",
    synonyms: ["calendar view", "switch view", "weekdays", "five days"],
    section: "Calendar",
    scopes: ["calendar"],
  },
  viewWeek: {
    title: "Week view",
    description: "Show the calendar as a full week.",
    synonyms: ["calendar view", "switch view", "seven days"],
    section: "Calendar",
    scopes: ["calendar"],
  },
  viewMonth: {
    title: "Month view",
    description: "Show the calendar as a month.",
    synonyms: ["calendar view", "switch view", "overview"],
    section: "Calendar",
    scopes: ["calendar"],
  },
  previousTask: {
    title: "Previous task",
    description: "Open the task above the current one in the list.",
    synonyms: ["up", "step", "move", "tasks"],
    section: "Tasks",
    scopes: ["task"],
  },
  nextTask: {
    title: "Next task",
    description: "Open the task below the current one in the list.",
    synonyms: ["down", "step", "move", "tasks"],
    section: "Tasks",
    scopes: ["task"],
  },
  newCard: {
    title: "Write cards",
    description: "Start writing new cards in the deck you have open.",
    synonyms: ["flashcards", "add card", "new card", "deck", "study"],
    section: "Study",
    scopes: ["deck"],
  },
  study: {
    title: "Study the deck",
    description: "Start a study session for the deck you have open.",
    synonyms: ["flashcards", "review", "learn", "practice", "deck"],
    section: "Study",
    scopes: ["deck"],
  },
} satisfies Record<ShortcutName, ShortcutMeta>;

export const SHORTCUT_NAMES: ShortcutName[] = Object.keys(HOTKEYS).filter(isShortcutName);

export function isShortcutName(name: string): name is ShortcutName {
  return Object.hasOwn(HOTKEYS, name);
}

export function shortcutSettingId<N extends ShortcutName>(name: N) {
  return `shortcuts.${name}` as const;
}

/// A shortcut the app owns and the user cannot move: it has its own listener (capture
/// phase, editor, or a mode with fixed meaning). Listed read only in Settings, and no
/// rebindable shortcut may take its keys.
export interface FixedShortcut {
  label: string;
  /// The Settings page that lists it: one of `SHORTCUT_PAGES`, or `General` for the
  /// Shortcuts page itself.
  section: ShortcutPage | "General";
  /// TanStack hotkey strings; each is one way to do it.
  keys: string[];
  scopes: ShortcutScope[];
}

export const FIXED_SHORTCUTS: FixedShortcut[] = [
  { label: "Copy", section: "General", keys: ["Mod+C"], scopes: GLOBAL },
  { label: "Cut", section: "General", keys: ["Mod+X"], scopes: GLOBAL },
  { label: "Paste", section: "General", keys: ["Mod+V"], scopes: GLOBAL },
  { label: "Paste without formatting", section: "General", keys: ["Mod+Shift+V"], scopes: GLOBAL },
  { label: "Select all", section: "General", keys: ["Mod+A"], scopes: GLOBAL },
  { label: "Undo", section: "General", keys: ["Mod+Z"], scopes: GLOBAL },
  { label: "Redo", section: "General", keys: ["Mod+Shift+Z", "Mod+Y"], scopes: GLOBAL },
  {
    label: "Close a dialog or menu, stop editing, or go back to the list",
    section: "General",
    keys: ["Escape"],
    scopes: GLOBAL,
  },
  {
    label: "Open the context menu",
    section: "General",
    keys: ["ContextMenu", "Shift+F10"],
    scopes: GLOBAL,
  },
  { label: "Submit a form or a card", section: "General", keys: ["Mod+Enter"], scopes: GLOBAL },
  {
    label: "Move between rows",
    section: "Navigation",
    keys: ["ArrowUp", "ArrowDown", "J", "K"],
    scopes: ["lists"],
  },
  { label: "Find in a PDF", section: "Files", keys: ["Mod+F"], scopes: ["pdf"] },
  { label: "Next match in a PDF", section: "Files", keys: ["Enter"], scopes: ["pdf"] },
  { label: "Previous match in a PDF", section: "Files", keys: ["Shift+Enter"], scopes: ["pdf"] },
  {
    label: "Show the answer, then rate Good",
    section: "Study",
    keys: ["Space", "Enter"],
    scopes: ["study"],
  },
  { label: "Rate a card", section: "Study", keys: ["1", "2", "3", "4"], scopes: ["study"] },
  { label: "Undo the last rating", section: "Study", keys: ["Z"], scopes: ["study"] },
  {
    label: "Flip between front and back while writing a card",
    section: "Study",
    keys: ["Tab"],
    scopes: ["deck"],
  },
  {
    label: "Add the card you are writing",
    section: "Study",
    keys: ["Mod+Enter"],
    scopes: ["deck"],
  },
  // The page editor's own keys. Its scope never clashes with a rebindable shortcut: while the
  // cursor is in a page the editor has these keys, and elsewhere the shortcut keeps them.
  { label: "Bold", section: "Editor", keys: ["Mod+B"], scopes: EDITOR },
  { label: "Italic", section: "Editor", keys: ["Mod+I"], scopes: EDITOR },
  { label: "Underline", section: "Editor", keys: ["Mod+U"], scopes: EDITOR },
  { label: "Strikethrough", section: "Editor", keys: ["Mod+Shift+S"], scopes: EDITOR },
  { label: "Inline code", section: "Editor", keys: ["Mod+E"], scopes: EDITOR },
  {
    label: "Highlight the selected text",
    section: "Editor",
    keys: ["Mod+Shift+H"],
    scopes: EDITOR,
  },
  { label: "Normal text", section: "Editor", keys: ["Mod+Alt+0"], scopes: EDITOR },
  { label: "Heading 1", section: "Editor", keys: ["Mod+Alt+1"], scopes: EDITOR },
  { label: "Heading 2", section: "Editor", keys: ["Mod+Alt+2"], scopes: EDITOR },
  { label: "Heading 3", section: "Editor", keys: ["Mod+Alt+3"], scopes: EDITOR },
  { label: "Heading 4", section: "Editor", keys: ["Mod+Alt+4"], scopes: EDITOR },
  { label: "Heading 5", section: "Editor", keys: ["Mod+Alt+5"], scopes: EDITOR },
  { label: "Heading 6", section: "Editor", keys: ["Mod+Alt+6"], scopes: EDITOR },
  { label: "Bulleted list", section: "Editor", keys: ["Mod+Shift+8"], scopes: EDITOR },
  { label: "Numbered list", section: "Editor", keys: ["Mod+Shift+7"], scopes: EDITOR },
  { label: "Checklist", section: "Editor", keys: ["Mod+Shift+9"], scopes: EDITOR },
  { label: "Quote", section: "Editor", keys: ["Mod+Shift+B"], scopes: EDITOR },
  { label: "Code block", section: "Editor", keys: ["Mod+Alt+C"], scopes: EDITOR },
  { label: "Duplicate the current line", section: "Editor", keys: ["Mod+D"], scopes: EDITOR },
  { label: "New line inside a block", section: "Editor", keys: ["Shift+Enter"], scopes: EDITOR },
  { label: "Indent a list item or a line", section: "Editor", keys: ["Tab"], scopes: EDITOR },
  {
    label: "Outdent a list item or a line",
    section: "Editor",
    keys: ["Shift+Tab"],
    scopes: EDITOR,
  },
  {
    label: "Show the result of a formula, diagram, circuit, plot or mind map",
    section: "Editor",
    keys: ["Mod+Enter"],
    scopes: EDITOR,
  },
  { label: "Next match in Find in page", section: "Editor", keys: ["Enter"], scopes: EDITOR },
  {
    label: "Previous match in Find in page",
    section: "Editor",
    keys: ["Shift+Enter"],
    scopes: EDITOR,
  },
  {
    label: "Delete the selected blocks",
    section: "Editor",
    keys: ["Backspace", "Delete"],
    scopes: EDITOR,
  },
];

export function scopesOverlap(a: readonly ShortcutScope[], b: readonly ShortcutScope[]): boolean {
  // The page editor's keys are its own: the editor has them while typing, so they are never
  // a clash for a shortcut that works elsewhere.
  if (a.includes("editor") !== b.includes("editor")) return false;
  if (a.includes("global") || b.includes("global")) return true;
  return a.some((scope) => b.includes(scope));
}

function platformOf(mac: boolean) {
  return mac ? "mac" : "windows";
}

/// The canonical spelling, so `Shift+Mod+P` and `Mod+Shift+P` compare equal.
function canonical(hotkey: string, mac: boolean): string {
  try {
    return normalizeHotkey(hotkey, platformOf(mac));
  } catch {
    return hotkey;
  }
}

/// What `overrides` holds: a hotkey, or null for "unassigned". A shortcut that is
/// absent has no override and keeps its default.
export type ShortcutOverrides = Partial<Record<ShortcutName, string | null>>;
export type ShortcutMap = Record<ShortcutName, string | null>;

const logged = new Set<string>();

function logOnce(message: string) {
  if (logged.has(message)) return;
  logged.add(message);
  logger.warn("shortcuts", message);
}

function fixedConflict(hotkey: string, scopes: readonly ShortcutScope[], mac: boolean) {
  const wanted = canonical(hotkey, mac);
  return FIXED_SHORTCUTS.find(
    (fixed) =>
      scopesOverlap(fixed.scopes, scopes) && fixed.keys.some((k) => canonical(k, mac) === wanted),
  );
}

/// The key every shortcut really has. Defaults come from `HOTKEYS`, an override replaces
/// one, and null stays unassigned. Two active shortcuts on one key in overlapping scopes
/// can never come out: an explicit override beats a default, earlier registry order beats
/// later, and every loser (or one that clashes with a fixed shortcut) becomes unassigned,
/// logged once. So a hand edited `settings.json` cannot create a double assignment.
export function resolveShortcuts(overrides: ShortcutOverrides, mac = IS_MAC): ShortcutMap {
  const resolved = new Map<ShortcutName, string | null>();
  const explicit = SHORTCUT_NAMES.filter((n) => overrides[n] != null);
  const implicit = SHORTCUT_NAMES.filter((n) => overrides[n] === undefined);
  const accepted: { name: ShortcutName; key: string }[] = [];
  for (const name of SHORTCUT_NAMES) if (overrides[name] === null) resolved.set(name, null);
  for (const name of [...explicit, ...implicit]) {
    const hotkey = overrides[name] ?? HOTKEYS[name];
    const key = canonical(hotkey, mac);
    const { scopes } = SHORTCUT_META[name];
    const fixed = fixedConflict(hotkey, scopes, mac);
    const rival = accepted.find(
      (a) => a.key === key && scopesOverlap(SHORTCUT_META[a.name].scopes, scopes),
    );
    if (fixed || rival) {
      resolved.set(name, null);
      logOnce(
        `Shortcut ${name} (${hotkey}) clashes with ${rival ? rival.name : fixed?.label}, leaving it unassigned`,
      );
      continue;
    }
    resolved.set(name, hotkey);
    accepted.push({ name, key });
  }
  // SAFETY: every name was resolved above, in registry order.
  return Object.fromEntries(SHORTCUT_NAMES.map((n) => [n, resolved.get(n) ?? null])) as ShortcutMap;
}

/// Whether two hotkeys are the same key press, however they are spelled.
export function hotkeyEquals(a: string, b: string, mac = IS_MAC): boolean {
  return canonical(a, mac) === canonical(b, mac);
}

export type Conflict = { kind: "shortcut"; name: ShortcutName } | { kind: "fixed"; label: string };

/// What already uses `hotkey` where `name` would be active, if anything. A fixed
/// shortcut wins over a rebindable one.
export function findConflict(
  map: ShortcutMap,
  name: ShortcutName,
  hotkey: string,
  mac = IS_MAC,
): Conflict | null {
  const { scopes } = SHORTCUT_META[name];
  const fixed = fixedConflict(hotkey, scopes, mac);
  if (fixed) return { kind: "fixed", label: fixed.label };
  const wanted = canonical(hotkey, mac);
  for (const other of SHORTCUT_NAMES) {
    const key = map[other];
    if (other === name || key === null) continue;
    if (canonical(key, mac) === wanted && scopesOverlap(SHORTCUT_META[other].scopes, scopes)) {
      return { kind: "shortcut", name: other };
    }
  }
  return null;
}

const numbered = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`);

/// The keys with names, as `KeyboardEvent.key` spells them. Any single character is a
/// key too. TanStack accepts every capitalized word as a key, so the list is here: it
/// must not lose a name a saved binding may use.
const NAMED_KEYS = new Set([
  ...numbered("F", 24),
  ..."ArrowUp ArrowDown ArrowLeft ArrowRight Home End PageUp PageDown".split(" "),
  ..."Enter Escape Space Tab Backspace Delete Insert Clear Cancel".split(" "),
  ..."CapsLock NumLock ScrollLock Pause PrintScreen ContextMenu Help Fn FnLock".split(" "),
  ..."Hyper Super Again Copy Cut Paste Undo Find Open Props Select".split(" "),
  ..."Power Standby WakeUp Eject LaunchMail LaunchMediaPlayer".split(" "),
  ...numbered("LaunchApplication", 2),
  ..."BrowserBack BrowserFavorites BrowserForward BrowserHome".split(" "),
  ..."BrowserRefresh BrowserSearch BrowserStop".split(" "),
  ..."MediaPlayPause MediaStop MediaTrackNext MediaTrackPrevious".split(" "),
  ..."AudioVolumeDown AudioVolumeMute AudioVolumeUp".split(" "),
  ..."Convert NonConvert KanaMode Hiragana Katakana HangulMode HanjaMode".split(" "),
  ..."Zenkaku Hankaku ZenkakuHankaku".split(" "),
]);

/// Other spellings of a key, in lower case, with the name it stands for.
const KEY_SPELLINGS = new Map([
  ...[...NAMED_KEYS].map((name) => [name.toLowerCase(), name] as const),
  ["plus", "+"],
  ["esc", "Escape"],
  ["return", "Enter"],
  ["spacebar", "Space"],
  ["del", "Delete"],
  ["up", "ArrowUp"],
  ["down", "ArrowDown"],
  ["left", "ArrowLeft"],
  ["right", "ArrowRight"],
  ["pgup", "PageUp"],
  ["pgdn", "PageDown"],
]);

/// Where the key starts in `hotkey`: after the last `+`, which may itself be the key.
const keyStart = (hotkey: string) =>
  hotkey.endsWith("++") ? hotkey.length - 1 : hotkey.lastIndexOf("+") + 1;

/// `hotkey` with its key named as TanStack names it. A saved binding may spell it
/// another way ("mod+esc"), since the CLI saves what it is given.
export function spellHotkey(hotkey: string): string {
  const start = keyStart(hotkey);
  const name = KEY_SPELLINGS.get(hotkey.slice(start).trim().toLowerCase());
  return name ? hotkey.slice(0, start) + name : hotkey;
}

/// Valid syntax and a key that exists: one character, a named key, or a physical key
/// such as `[KeyS]`.
function isKnownHotkey(hotkey: string): boolean {
  const spelled = spellHotkey(hotkey);
  if (!validateHotkey(spelled).valid) return false;
  const key = spelled.slice(keyStart(spelled)).trim();
  if (key.startsWith("[")) return true;
  const name = normalizeKeyName(key);
  return [...name].length === 1 || NAMED_KEYS.has(name);
}

export type BindingCheck = { ok: true } | { ok: false; message: string };

function hasCommandModifier(hotkey: string): boolean {
  const parsed = parseHotkey(hotkey);
  return parsed.ctrl || parsed.alt || parsed.meta;
}

/// Whether `hotkey` is a binding `name` may have: a hotkey TanStack can parse, and one
/// with Cmd, Ctrl or Alt unless the shortcut is a bare key today (a bare letter would
/// fire while someone is typing, so only shortcuts that are already bare may stay bare).
export function checkBinding(name: ShortcutName, hotkey: string): BindingCheck {
  if (!hotkey || !isKnownHotkey(hotkey)) {
    return { ok: false, message: "That key combination can't be used." };
  }
  try {
    const parsed = parseHotkey(spellHotkey(hotkey));
    if (isModifierKey(parsed.key ?? "")) {
      return { ok: false, message: "Press a key together with the modifiers." };
    }
    const defaultIsBare = !hasCommandModifier(HOTKEYS[name]) && !/\+/.test(HOTKEYS[name]);
    if (!defaultIsBare && !hasCommandModifier(hotkey)) {
      return { ok: false, message: "Hold Cmd, Ctrl or Alt together with the key." };
    }
  } catch {
    return { ok: false, message: "That key combination can't be used." };
  }
  return { ok: true };
}

/// The TanStack hotkey for a key press, with Cmd on a Mac and Ctrl elsewhere as `Mod`;
/// null for a bare modifier (still being held) or a press with no usable key.
export function hotkeyFromEvent(event: KeyboardEvent, mac = IS_MAC): string | null {
  if (isModifierKey(normalizeKeyName(event.key))) return null;
  try {
    const hotkey = normalizeHotkey(parseKeyboardEvent(event, platformOf(mac)), platformOf(mac));
    return isKnownHotkey(hotkey) ? hotkey : null;
  } catch {
    return null;
  }
}

/// One keycap label per key, in the platform's usual order and symbols.
export function displayParts(hotkey: string, mac = IS_MAC): string[] {
  // SAFETY: a binding is a hotkey `checkBinding` accepted, or one of the defaults.
  const chord = hotkey as DisplayHotkeyChord;
  return formatForDisplay(chord, { platform: platformOf(mac), parts: true });
}

/// `⇧⌘P` on a Mac, `Ctrl+Shift+P` elsewhere.
export function displayText(hotkey: string, mac = IS_MAC): string {
  return displayParts(hotkey, mac).join(mac ? "" : "+");
}

const MODIFIER_WORDS = new Map([
  ["⌘", ["cmd", "command", "ctrl", "control"]],
  ["⌃", ["ctrl", "control"]],
  ["⌥", ["alt", "option"]],
  ["⇧", ["shift"]],
]);

/// Words someone would type to find a shortcut by its key: "cmd k", "ctrl shift p".
export function keySynonyms(hotkey: string | null): string[] {
  if (hotkey === null) return ["not set", "unassigned", "no shortcut"];
  const parts = displayParts(hotkey, true);
  const key = (parts.at(-1) ?? "").toLowerCase();
  const modifiers = parts.slice(0, -1);
  // One spelling per way a person might name the modifier set.
  const spellings = [0, 1, 2, 3].map((variant) =>
    modifiers.map((m) => {
      const words = MODIFIER_WORDS.get(m) ?? [m.toLowerCase()];
      return words[Math.min(variant, words.length - 1)];
    }),
  );
  const order = ["cmd", "command", "ctrl", "control", "alt", "option", "shift"];
  const phrases = spellings.map((words) =>
    [...words.toSorted((a, b) => order.indexOf(a) - order.indexOf(b)), key].join(" "),
  );
  const shiftFirst = spellings.map((words) => [...words, key].join(" "));
  return [...new Set([...phrases, ...shiftFirst])];
}
