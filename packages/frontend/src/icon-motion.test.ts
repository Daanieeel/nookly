import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SOURCE = join(process.cwd(), "src");

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

/// Hover groups that are no row or card of their own: whole areas of a page, where moving
/// every icon at once would be noise.
const AREAS = ["group/app", "group/lane", "group/banner", "group/media", "group/area", "group/bar"];

/// What is a thing under the pointer already: buttons, the cards that are one, and the
/// sidebar's rows, which hold their own buttons.
const PRESSABLE = /^<(button|Button|GalleryCard|SidebarMenuItem|SidebarMenuSubItem)\b/;

/// The opening tag around a place in a file, braces and all.
function tagAround(source: string, at: number) {
  const opening = /<[A-Za-z]/g;
  let start = 0;
  for (const found of source.slice(0, at).matchAll(opening)) start = found.index;
  let depth = 0;
  let end = start;
  for (; end < source.length; end++) {
    if (source[end] === "{") depth++;
    else if (source[end] === "}") depth--;
    else if (source[end] === ">" && depth === 0 && source[end - 1] !== "=") break;
  }
  return { start, text: source.slice(start, end) };
}

/// Every element that styles itself as one thing under the pointer (Tailwind's `group`) and
/// does not say so to the icons in it.
function unmarkedRows(): string[] {
  const files = readdirSync(SOURCE, { recursive: true, encoding: "utf8" }).filter(
    (file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"),
  );
  return files.flatMap((file) => {
    const source = readFileSync(join(SOURCE, file), "utf8");
    // A class string holding the word `group`, alone or named.
    const classes = /"(?:[^"\n]*\s)?(group(?:\/[\w-]+)?)(?:\s[^"\n]*)?"/g;
    return [...source.matchAll(classes)].flatMap((found) => {
      const [text, group] = found;
      const line = source.slice(source.lastIndexOf("\n", found.index) + 1, found.index);
      // `role="group"` names a set of controls, not a hover group.
      if (AREAS.includes(group) || (text === '"group"' && line.includes("role="))) return [];
      const tag = tagAround(source, found.index);
      // A string of the code, not of an element's classes.
      const inTag =
        tag.text.startsWith("<") &&
        found.index < tag.start + tag.text.length &&
        tag.text.includes("className");
      if (!inTag || PRESSABLE.test(tag.text)) return [];
      return tag.text.includes("data-glass-group") ? [] : [`${file}: ${group}`];
    });
  });
}

describe("icons in motion", () => {
  it("are switched on for the whole desktop app, menus and dialogs included", () => {
    expect(read("../../apps/desktop/index.html")).toMatch(/<html[^>]*\sdata-glass-motion[\s>]/);
  });

  it("take their motions from the icon package's stylesheet", () => {
    expect(read("src/styles.css")).toContain('@import "@d_danieeel/glass-icons/motion.css";');
  });

  it("move with the row or card they are in, wherever one lights up as a whole", () => {
    expect(unmarkedRows()).toEqual([]);
  });
});
