import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { generate } from "../../../scripts/glass-icons.ts";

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
  const glass = imported(files, /@nookly\/glass-icons/)
    .filter((name) => /^[A-Z]\w+Icon$/.test(name))
    .map((name) => `Icon${name.replace(/Icon$/, "")}`);
  return new Set([...own, ...glass, ...tablerIcons(files)]);
}

const phone = sources(join(__dirname, "..", ".."));
const desktop = sources(join(__dirname, "..", "..", "..", "..", "..", "packages"));

/// The phone draws the desktop's glass icon for each thing it shows and no others, never a
/// system symbol in their place. Brand logos are the only ones that stay Tabler's.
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

  it("are the desktop's glass drawings, Tabler is left to brand logos", () => {
    expect([...tablerIcons(phone)].filter((name) => !/^IconBrand/.test(name)).sort()).toEqual([]);
  });

  it("have the same names and drawings as the desktop's list", () => {
    const desktopList = readFileSync(
      join(
        __dirname,
        "..",
        "..",
        "..",
        "..",
        "..",
        "packages",
        "frontend",
        "src",
        "components",
        "icons.tsx",
      ),
      "utf8",
    );
    const written = readFileSync(join(__dirname, "..", "generated", "glass-icons.tsx"), "utf8");
    expect(written).toEqual(generate(desktopList));
  });

  it("never come from SF Symbols", () => {
    const symbols = phone.filter((file) => readFileSync(file, "utf8").includes("expo-symbols"));
    expect(symbols).toEqual([]);
  });
});
