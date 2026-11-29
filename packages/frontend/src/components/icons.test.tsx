import { cleanup, render } from "@testing-library/react";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { MODULE_GLASS_ICONS } from "#/components/glass-icons.tsx";
import * as set from "#/components/icons.tsx";
import { MODULE_ICONS, MODULE_KEYS } from "#/lib/modules.ts";

afterEach(cleanup);

const SOURCE = join(__dirname, "..");
const ADAPTER = join("components", "icons.tsx");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const ICONS: [string, set.Icon][] = Object.entries(set).filter(([name]) => name.startsWith("Icon"));
const OWN = ICONS.filter(([name]) => !name.startsWith("IconBrand"));

function svgOf(node: React.ReactElement): SVGSVGElement {
  const { container } = render(node);
  const svg = container.querySelector("svg");
  if (!svg) throw new Error("no svg");
  return svg;
}

function drawingOf(node: React.ReactElement): string {
  const name = svgOf(node).getAttribute("data-glass-icon") ?? "";
  cleanup();
  return name;
}

describe("the desktop's icons", () => {
  it("come from the app's own set, never straight from the line icon library", () => {
    const strays = sources(SOURCE)
      .filter((file) => readFileSync(file, "utf8").includes('"@tabler/icons-react"'))
      .map((file) => relative(SOURCE, file));
    // Code languages are shown as logos in their own colours, which the phone draws from
    // the same file, so the two without a logo keep the line icons there.
    expect(strays.sort()).toEqual([ADAPTER, join("features", "notes", "language-marks.tsx")]);
  });

  it("take nothing from any other icon library", () => {
    const strays = sources(SOURCE)
      .filter((file) =>
        /from "(lucide-react|react-icons|@heroicons|@phosphor-icons|@radix-ui\/react-icons)/.test(
          readFileSync(file, "utf8"),
        ),
      )
      .map((file) => relative(SOURCE, file));
    expect(strays).toEqual([]);
  });

  it("are what the shared base components draw too", () => {
    const base = join(SOURCE, "..", "..", "ui", "src");
    const strays = sources(base)
      .filter((file) =>
        /from "(lucide-react|@tabler\/icons-react)/.test(readFileSync(file, "utf8")),
      )
      .map((file) => relative(base, file));
    expect(strays).toEqual([]);
  });

  it("only take brand logos from that library", () => {
    const text = readFileSync(join(SOURCE, ADAPTER), "utf8");
    const taken = [...text.matchAll(/\{([^}]*)\}\s*from\s*"@tabler\/icons-react"/g)].flatMap(
      (block) => block[1].match(/\bIcon\w+/g) ?? [],
    );
    expect(taken.length).toBeGreaterThan(0);
    expect(taken.filter((name) => !name.startsWith("IconBrand"))).toEqual([]);
  });

  it.each(OWN)("%s is drawn small and flat unless a large size is asked for", (_name, Icon) => {
    const small = svgOf(<Icon />);
    expect(small.getAttribute("data-glass-variant")).toBe("flat");
    expect(small.getAttribute("width")).toBe("24");
    cleanup();
    expect(svgOf(<Icon size={16} />).getAttribute("data-glass-variant")).toBe("flat");
    cleanup();
    const large = svgOf(<Icon size={20} className="text-destructive" />);
    expect(large.getAttribute("data-glass-variant")).toBe("glass");
    expect(large.getAttribute("class")).toBe("text-destructive");
    expect(large.innerHTML).toContain("currentColor");
  });

  it.each(ICONS)("%s is a component object, not a bare function", (_name, Icon) => {
    // The context menu takes an icon, or a function that picks one, and tells them apart.
    expect(Icon).not.toBeInstanceOf(Function);
  });

  it("keeps a chosen colour", () => {
    expect(svgOf(<set.IconFolder color="#3b82f6" />).innerHTML).toContain("#3b82f6");
    cleanup();
    expect(svgOf(<set.IconFolder color={undefined} />).innerHTML).toContain("currentColor");
  });

  it("draws two names alike only where they mean the same thing", () => {
    const names = new Map<string, string[]>();
    for (const [name, Icon] of OWN) {
      const drawing = drawingOf(<Icon />);
      names.set(drawing, [...(names.get(drawing) ?? []), name]);
    }
    expect([...names.values()].filter((group) => group.length > 1).sort()).toEqual([
      ["IconCalendarClock", "IconCalendarTime"],
      ["IconChartBar", "IconReportAnalytics"],
      ["IconCircleCheck", "IconCircleCheckFilled"],
      ["IconPinFilled", "IconPinned"],
      ["IconTrash", "IconTrashFilled"],
    ]);
  });

  it.each(MODULE_KEYS)("show the %s module the same in the sidebar and elsewhere", (module) => {
    const Flat = MODULE_ICONS[module];
    const Glass = MODULE_GLASS_ICONS[module];
    expect(drawingOf(<Flat />)).toBe(drawingOf(<Glass />));
  });
});
