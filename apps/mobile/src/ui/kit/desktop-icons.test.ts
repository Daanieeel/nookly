import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/// Every source file under `dir`, tests left out.
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/// The icon names a set of files imports from any of these places.
function imported(files: string[], from: RegExp): string[] {
  const block = new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*"(?:${from.source})"`, "g");
  return files.flatMap((file) =>
    [...readFileSync(file, "utf8").matchAll(block)].flatMap(
      (match) => match[1].match(/\b[A-Z]\w*\b/g) ?? [],
    ),
  );
}

/// The Tabler icons a set of files imports.
const tablerIcons = (files: string[]) =>
  new Set(
    imported(files, /@tabler\/icons-react(?:-native)?/).filter((name) => /^Icon[A-Z]/.test(name)),
  );

/// What the desktop shows, by name. It draws its own icons, each under the name of the line
/// icon for the same thing (`components/icons.tsx`), and a few straight from the glass set,
/// where `CloudXIcon` stands for `IconCloudX`.
function desktopIcons(files: string[]): Set<string> {
  const own = imported(files, /#\/components\/icons\.tsx/).filter((name) =>
    /^Icon[A-Z]/.test(name),
  );
  const glass = imported(files, /@d_danieeel\/glass-icons/)
    .filter((name) => /^[A-Z]\w+Icon$/.test(name))
    .map((name) => `Icon${name.replace(/Icon$/, "")}`);
  return new Set([...own, ...glass, ...tablerIcons(files)]);
}

const phone = sources(join(__dirname, "..", ".."));
const desktop = sources(join(__dirname, "..", "..", "..", "..", "..", "packages"));

/// The phone draws the Tabler icon for each thing the desktop shows and no others, never a
/// system symbol in their place.
describe("the phone's icons", () => {
  it("each stand for something the desktop shows with an icon", () => {
    const theirs = desktopIcons(desktop);
    const extra = [...tablerIcons(phone)].filter((name) => !theirs.has(name)).sort();
    expect(extra).toEqual([]);
  });

  it("on the system's bar buttons are drawn from desktop icons too", () => {
    const theirs = desktopIcons(desktop);
    const drawn = readdirSync(join(__dirname, "..", "..", "..", "assets", "toolbar"))
      .map((file) => file.replace(/(@\dx)?\.png$/, ""))
      .map((name) => `Icon${name.replace(/(^|-)(\w)/g, (_, _dash, c: string) => c.toUpperCase())}`);
    expect([...new Set(drawn)].filter((name) => !theirs.has(name))).toEqual([]);
  });

  it("never come from SF Symbols", () => {
    const symbols = phone.filter((file) => readFileSync(file, "utf8").includes("expo-symbols"));
    expect(symbols).toEqual([]);
  });
});
