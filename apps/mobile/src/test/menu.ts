import { memorySource } from "../anki/zip.ts";
import type { Confirmation, MenuEntry, MenuItem, MenuOptions, MenuPresenter } from "../ui/menu.tsx";

/// A menu that shows nothing and remembers what it was asked to show (a menu or a
/// confirmation), so a test can read the actions offered and choose one.
export class RecordingMenu implements MenuPresenter {
  private shown: MenuItem[] = [];
  /// The title of the confirmation asked last.
  asked: string | null = null;

  /// How the menu shown last was presented: `card` for a dialog in the middle.
  presentation: string = "sheet";

  show(_title: string | undefined, entries: MenuEntry[], options?: MenuOptions) {
    this.asked = null;
    this.presentation = options?.presentation ?? "sheet";
    this.shown = entries.flatMap((entry) => (entry === "separator" ? [] : [entry]));
  }

  confirm(confirmation: Confirmation) {
    this.asked = confirmation.title;
    this.shown = confirmation.actions;
  }

  /// The labels of the menu shown last.
  labels(): string[] {
    return this.shown.map((item) => item.label);
  }

  /// The items of the menu shown last.
  items(): MenuItem[] {
    return this.shown;
  }

  /// Chooses an action of the menu shown last.
  choose(label: string) {
    const item = this.shown.find((i) => i.label === label);
    if (!item) throw new Error(`The menu has no "${label}": ${this.labels().join(", ")}`);
    item.onPress?.();
  }
}

/// A clipboard that keeps what was copied.
export class RecordingClipboard {
  copied: string[] = [];

  async copy(text: string) {
    this.copied.push(text);
  }
}

/// A file picker that always picks the same file: some text (or backs out, with null), or the
/// bytes of a package under a name.
export class FixedFilePicker {
  readonly text: string | null;
  readonly bytes: { name: string; data: Uint8Array } | null;

  constructor(text: string | null, bytes: { name: string; data: Uint8Array } | null = null) {
    this.text = text;
    this.bytes = bytes;
  }

  async pick() {
    if (this.bytes) {
      const { name, data } = this.bytes;
      return {
        name,
        text: async () => new TextDecoder().decode(data),
        source: () => memorySource(data),
      };
    }
    const text = this.text;
    if (text === null) return null;
    return {
      name: "file.nookly.json",
      text: async () => text,
      source: () => memorySource(new TextEncoder().encode(text)),
    };
  }
}
