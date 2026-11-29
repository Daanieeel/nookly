import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import * as library from "./index.ts";
import {
  CalendarIcon,
  ChartIcon,
  ClockEditIcon,
  ClockPlusIcon,
  DesktopAlertIcon,
  FolderIcon,
  GlassIconProvider,
  LinkPlusIcon,
  MailAlertIcon,
  PapersIcon,
  PencilPlusIcon,
  PlusIcon,
  SheetStackIcon,
  StackIcon,
  TopologyIcon,
  UserMinusIcon,
  type GlassIcon,
} from "./index.ts";

afterEach(cleanup);

const ICONS = Object.entries(library).filter((entry): entry is [string, GlassIcon] =>
  entry[0].endsWith("Icon"),
);

function svgOf(node: React.ReactElement): SVGSVGElement {
  const { container } = render(node);
  const svg = container.querySelector("svg");
  if (!svg) throw new Error("no svg");
  return svg;
}

/// The colours of the solid back shape, top first.
function backColors(svg: SVGSVGElement): (string | null)[] {
  const stops = svg.querySelectorAll("linearGradient[id$='-back'] stop");
  return [...stops].map((stop) => stop.getAttribute("stop-color"));
}

/// The glass pane's two stops, top first.
function glassStops(svg: SVGSVGElement) {
  return [...svg.querySelectorAll("linearGradient[id$='-glass'] stop")].map((stop) => ({
    color: stop.getAttribute("stop-color") ?? "",
    opacity: Number(stop.getAttribute("stop-opacity")),
  }));
}

const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

/// A see through colour as it looks on a solid one.
function over(color: string, opacity: number, surface: string): string {
  const below = channels(surface);
  const mixed = channels(color).map((value, i) =>
    Math.round(value * opacity + below[i] * (1 - opacity)),
  );
  return `#${mixed.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

/// WCAG contrast between two colours, from 1 to 21.
function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, blue] = channels(hex).map((value) => {
      const part = value / 255;
      return part <= 0.040_45 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * blue;
  };
  const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

const glintOpacity = (svg: SVGSVGElement) =>
  Number(svg.querySelector("[data-part='glint'] path")?.getAttribute("stroke-opacity"));

const idsOf = (svg: Element) => [...svg.querySelectorAll("[id]")].map((node) => node.id);
const referencesOf = (svg: Element) =>
  [...svg.outerHTML.matchAll(/url\(#([^)]+)\)/g)].map((match) => match[1]);

describe("the icon set", () => {
  it("is large enough to cover an app", () => {
    expect(ICONS.length).toBeGreaterThan(250);
  });

  // No icon is a plain line drawing: each one, down to a chevron, has the set's own look.
  it.each(ICONS)("%s is glass when large and flat when small", (_name, Icon) => {
    const variant = (size: number) => {
      const drawn = svgOf(<Icon size={size} />).getAttribute("data-glass-variant");
      cleanup();
      return drawn;
    };
    expect([variant(24), variant(14)]).toEqual(["glass", "flat"]);
  });

  it.each(ICONS)("%s draws a 24 grid SVG at the asked size", (_name, Icon) => {
    for (const size of [14, 20]) {
      const svg = svgOf(<Icon size={size} />);
      expect(svg.getAttribute("viewBox")).toBe("0 0 24 24");
      expect(svg.getAttribute("width")).toBe(String(size));
      expect(svg.getAttribute("height")).toBe(String(size));
      expect(svg.getAttribute("data-glass-icon")).toBeTruthy();
      expect(svg.outerHTML).not.toMatch(/NaN|undefined/);
      cleanup();
    }
  });

  it("names every icon differently", () => {
    const names = ICONS.map(([, Icon]) => svgOf(<Icon />).getAttribute("data-glass-icon"));
    expect(new Set(names).size).toBe(ICONS.length);
  });

  it("draws every icon differently", () => {
    for (const size of [14, 20]) {
      const drawings = ICONS.map(([, Icon]) =>
        svgOf(<Icon size={size} />)
          .innerHTML.replace(/glass-\w+?-/g, "")
          .replace(/data-[\w-]+="[^"]*"/g, ""),
      );
      const twice = ICONS.filter((_, i) => drawings.indexOf(drawings[i]) !== i);
      expect(twice.map(([name]) => name)).toEqual([]);
      cleanup();
    }
  });

  it.each(ICONS)("%s only points at definitions of its own copy", (_name, Icon) => {
    for (const size of [14, 24]) {
      const { container } = render(
        <>
          <Icon size={size} />
          <Icon size={size} />
        </>,
      );
      const [first, second] = [...container.querySelectorAll("svg")];
      expect(idsOf(first).filter((id) => idsOf(second).includes(id))).toEqual([]);
      for (const svg of [first, second]) {
        expect(referencesOf(svg).filter((id) => !idsOf(svg).includes(id))).toEqual([]);
      }
      cleanup();
    }
  });
});

describe("small sizes", () => {
  const variant = (node: React.ReactElement) => svgOf(node).getAttribute("data-glass-variant");

  it("turns flat under 18 pixels and stays glass from there up", () => {
    expect(variant(<CalendarIcon size={17} />)).toBe("flat");
    expect(variant(<CalendarIcon size="14" />)).toBe("flat");
    expect(variant(<CalendarIcon size={18} />)).toBe("glass");
    expect(variant(<CalendarIcon />)).toBe("glass");
    expect(variant(<CalendarIcon size="1.5em" />)).toBe("glass");
  });

  it("draws whichever variant is asked for", () => {
    expect(variant(<CalendarIcon size={48} variant="flat" />)).toBe("flat");
    expect(variant(<CalendarIcon size={12} variant="glass" />)).toBe("glass");
  });

  it.each(ICONS)("%s is flat without any filter or gradient, in the text colour", (_n, Icon) => {
    const svg = svgOf(<Icon size={14} />);
    expect(svg.querySelectorAll("filter, linearGradient")).toHaveLength(0);
    expect(svg.innerHTML).toContain("currentColor");
    const painted = [...svg.querySelectorAll(":not(mask) > [fill], :not(mask) > g > [fill]")]
      .map((node) => node.getAttribute("fill"))
      .filter((fill) => fill !== "none" && !["#fff", "#000"].includes(fill ?? ""));
    expect(painted.filter((fill) => fill !== "currentColor")).toEqual([]);
  });

  it("takes a colour when flat", () => {
    expect(svgOf(<FolderIcon size={14} color="#3b82f6" />).innerHTML).toContain("#3b82f6");
    expect(svgOf(<CalendarIcon size={14} tone="color" />).innerHTML).toContain("#f86b8d");
  });

  it("names a flat icon for screen readers", () => {
    render(
      <>
        <CalendarIcon size={14} title="Calendar" />
        <PlusIcon size={14} aria-label="Add" />
      </>,
    );
    expect(screen.getByRole("img", { name: "Calendar" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Add" })).toBeTruthy();
  });
});

describe("accessibility", () => {
  it("is decoration unless it has a title", () => {
    const svg = svgOf(<CalendarIcon />);
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("role")).toBeNull();
  });

  it("is an image named by its title", () => {
    render(<CalendarIcon title="Calendar" />);
    expect(screen.getByRole("img", { name: "Calendar" }).getAttribute("aria-hidden")).toBeNull();
  });

  it("passes other SVG attributes through", () => {
    expect(svgOf(<CalendarIcon className="size-5" />).getAttribute("class")).toBe("size-5");
  });
});

describe("looks", () => {
  it("is neutral for a light surface unless told otherwise", () => {
    const svg = svgOf(<CalendarIcon />);
    expect(svg.getAttribute("data-glass-theme")).toBe("light");
    for (const color of backColors(svg)) expect(color).toMatch(/^#(\w\w)\1\1$/);
  });

  it("uses a quarter of the glass effect unless told otherwise", () => {
    const opacities = glassStops(svgOf(<CalendarIcon theme="dark" />)).map((stop) => stop.opacity);
    expect(opacities).toEqual([0.88, 0.813]);
    expect(glintOpacity(svgOf(<CalendarIcon />))).toBeCloseTo(0.32, 3);
  });

  it("shines more the stronger the glass is, within 0 and 1", () => {
    expect(glintOpacity(svgOf(<CalendarIcon strength={0} />))).toBeCloseTo(0.12, 3);
    expect(glintOpacity(svgOf(<CalendarIcon strength={1} />))).toBeCloseTo(0.92, 3);
    expect(glintOpacity(svgOf(<CalendarIcon strength={7} />))).toBeCloseTo(0.92, 3);
  });

  it("has its own colour in the colour tone", () => {
    expect(backColors(svgOf(<CalendarIcon tone="color" />))).toEqual(["#ff9bb2", "#f03a68"]);
  });

  it("takes any colour", () => {
    expect(backColors(svgOf(<FolderIcon color="#3b82f6" />))).toEqual(["#93bafa", "#3b82f6"]);
    expect(backColors(svgOf(<FolderIcon color="#fff" />))[1]).toBe("#ffffff");
  });

  it("stays neutral for a colour it cannot read", () => {
    const svg = svgOf(<FolderIcon color="rebeccapurple" />);
    expect(backColors(svg)).toEqual(backColors(svgOf(<FolderIcon />)));
    expect(svg.outerHTML).not.toMatch(/NaN/);
  });

  it("takes its defaults from the provider, and props win over them", () => {
    const provided = svgOf(
      <GlassIconProvider theme="dark" tone="color">
        <CalendarIcon />
      </GlassIconProvider>,
    );
    expect(provided.getAttribute("data-glass-theme")).toBe("dark");
    expect(backColors(provided)).toEqual(["#ff9bb2", "#f03a68"]);

    const overridden = svgOf(
      <GlassIconProvider theme="dark" tone="color">
        <CalendarIcon theme="light" tone="neutral" strength={1} />
      </GlassIconProvider>,
    );
    expect(overridden.getAttribute("data-glass-theme")).toBe("light");
    expect(backColors(overridden)).toEqual(["#8a8a8a", "#5a5a5a"]);
  });
});

// A grey icon has to be read at a glance at 20px, so its parts may not melt into one tone.
describe.each([
  ["light", "#fafafa"],
  ["dark", "#0e0e0e"],
] as const)("a grey icon on a %s surface", (theme, surface) => {
  const icon = () => svgOf(<CalendarIcon theme={theme} />);
  const glassOn = (svg: SVGSVGElement) =>
    glassStops(svg).map((stop) => over(stop.color, stop.opacity, surface));

  it("has a glass pane that stands out from the surface", () => {
    for (const glass of glassOn(icon())) expect(contrast(glass, surface)).toBeGreaterThan(7);
  });

  it("has marks that stand out from the glass", () => {
    const svg = icon();
    const mark = svg.querySelector("[data-part='mark'] circle")?.getAttribute("fill") ?? "";
    for (const glass of glassOn(svg)) expect(contrast(mark, glass)).toBeGreaterThan(7);
  });

  it("has a back shape that shows, and differs from the glass in front", () => {
    const svg = icon();
    const glass = glassOn(svg);
    for (const [i, back] of backColors(svg).entries()) {
      expect(contrast(back ?? "", surface)).toBeGreaterThan(3);
      expect(contrast(back ?? "", glass[i])).toBeGreaterThan(2.5);
    }
  });
});

describe("what an icon shows", () => {
  it("draws the chart's three bars in front, not in the dimmer back shape", () => {
    const svg = svgOf(<ChartIcon />);
    const heights = [...svg.querySelectorAll("mask[id$='-inside'] rect")].map((bar) =>
      Number(bar.getAttribute("height")),
    );
    expect(heights).toHaveLength(3);
    expect(new Set(heights).size).toBe(3);
  });
});

// The links are the point of this one, so they have to show at 14 pixels too: a wide middle
// dot and the gap around it would swallow them, and a tiny one is lost.
describe("the topology icon", () => {
  const svg = () => svgOf(<TopologyIcon size={14} />);

  it("draws its links faint behind a middle dot of a middle size", () => {
    const icon = svg();
    expect(icon.querySelector("g[opacity='0.5'] path[stroke]")).not.toBeNull();
    const middle = icon.querySelector(":scope > circle");
    const radius = Number(middle?.getAttribute("r"));
    expect(radius).toBeGreaterThan(3.4);
    expect(radius).toBeLessThan(4);
  });
});

// A saved view's icon, shown at 14 pixels: layers that overlap merge into a blob there.
describe("the stack icon", () => {
  it("keeps its three layers apart", () => {
    const svg = svgOf(<StackIcon size={14} />);
    const edges = (rect: Element) => {
      const top = Number(rect.getAttribute("y"));
      return { top, bottom: top + Number(rect.getAttribute("height")) };
    };
    const behind = [...svg.querySelectorAll("g[opacity='0.5'] rect")].map(edges);
    const front = [...svg.querySelectorAll(":scope > rect")].map(edges);
    const layers = [...behind, ...front];
    expect(layers).toHaveLength(3);
    for (let i = 1; i < layers.length; i++) {
      expect(layers[i].top - layers[i - 1].bottom).toBeGreaterThanOrEqual(1.5);
    }
  });
});

// Large, there is room to show layers seen at an angle, which would be mush at 14 pixels.
describe("a large stack", () => {
  it("draws a soft cornered layer in front of two see through ones", () => {
    const svg = svgOf(<StackIcon size={32} />);
    const front = [...svg.querySelectorAll("mask[id$='-inside'] rect")];
    const behind = [...svg.querySelectorAll("g[mask$='-outside)'] rect[opacity]")];
    expect(front).toHaveLength(1);
    expect(behind).toHaveLength(2);
    // The lowest comes first and is the faintest, and each is shaded on its own.
    const [low, middle] = behind.map((layer) => Number(layer.getAttribute("opacity")));
    expect(low).toBeLessThan(middle ?? 0);
    expect(middle).toBeLessThan(0.7);
    expect(svg.querySelectorAll("g[mask$='-outside)'] g[filter$='-jelly)']")).toHaveLength(2);
    // One shape three times over, so the edges line up.
    const forms = [...front, ...behind].map(
      (layer) => `${layer.getAttribute("width")} ${layer.getAttribute("rx")}`,
    );
    expect(new Set(forms).size).toBe(1);
  });

  it("has two relatives drawn as sheets and as papers", () => {
    const names = [SheetStackIcon, PapersIcon].map((Icon) =>
      svgOf(<Icon />).getAttribute("data-glass-icon"),
    );
    expect(names).toEqual(["sheet-stack", "papers"]);
  });
});

// The layering only reads if each sheet behind shows through the others.
describe.each([
  ["papers", PapersIcon],
  ["sheet stack", SheetStackIcon],
])("the %s icon", (_name, Icon) => {
  const sheets = (svg: Element, within: string) =>
    [...svg.querySelectorAll(`${within} rect[opacity]`)].map((sheet) =>
      Number(sheet.getAttribute("opacity")),
    );

  it("draws two see through sheets behind, each in a tone of its own", () => {
    const svg = svgOf(<Icon size={48} />);
    const tones = sheets(svg, "g[mask$='-outside)']");
    expect(tones).toHaveLength(2);
    expect(new Set(tones).size).toBe(2);
    expect(Math.max(...tones)).toBeLessThan(1);
    // Each is shaded on its own, so its edge shows where the two cross.
    expect(svg.querySelectorAll("g[mask$='-outside)'] g[filter$='-jelly)']")).toHaveLength(2);
  });

  it("keeps the two tones when flat", () => {
    expect(new Set(sheets(svgOf(<Icon size={14} />), "g[opacity='0.5']")).size).toBe(2);
  });
});

// Small and large are one icon, so a coloured one has to keep its look as it shrinks.
describe("a small icon in the colour tone", () => {
  const small = () => svgOf(<SheetStackIcon size={14} tone="color" />);

  it("takes the middle of the colours the large one is shaded with", () => {
    const [top, bottom] = backColors(svgOf(<SheetStackIcon tone="color" />));
    const middle = over(top ?? "", 0.5, bottom ?? "");
    expect(small().innerHTML).toContain(middle);
  });

  it("is a shade deeper on a dark surface, where the large glass lets the dark through", () => {
    const front = (theme: "light" | "dark") =>
      svgOf(<FolderIcon size={14} tone="color" theme={theme} />)
        .querySelector(":scope > rect, :scope > path")
        ?.getAttribute("fill") ?? "";
    const brightness = (hex: string) => channels(hex).reduce((sum, value) => sum + value, 0);
    expect(brightness(front("dark"))).toBeLessThan(brightness(front("light")));
  });

  it("shows the back shape in the lighter colour, nearly solid, as the large one does", () => {
    const [top] = backColors(svgOf(<SheetStackIcon tone="color" />));
    expect(small().querySelector("g[opacity='0.85'] rect")?.getAttribute("fill")).toBe(top);
  });

  it("draws its lines in white, as the large one does", () => {
    const svg = small();
    expect(svg.querySelector("[data-part='mark'] path")?.getAttribute("stroke")).toBe("#ffffff");
    expect(svg.querySelector("mask[id$='-cut']")).toBeNull();
  });
});

// A bare sign in a corner cut out of the picture was hard to make out.
describe.each([
  ["clock edit", ClockEditIcon],
  ["clock plus", ClockPlusIcon],
  ["desktop alert", DesktopAlertIcon],
  ["link plus", LinkPlusIcon],
  ["mail alert", MailAlertIcon],
  ["pencil plus", PencilPlusIcon],
  ["user minus", UserMinusIcon],
])("the %s icon's sign", (_name, Icon) => {
  const radius = (circle: Element | null) => Number(circle?.getAttribute("r"));

  it.each([14, 48])("is cut into a round badge clear of the picture at %i pixels", (size) => {
    const svg = svgOf(<Icon size={size} />);
    const disc = svg.querySelector("[data-part='badge'] circle");
    const gap = svg.querySelector("mask[id$='-clear-badge'] circle");
    expect(radius(gap)).toBeGreaterThan(radius(disc) + 1.5);
    // The sign is a hole in the badge, not a line beside the picture.
    expect(svg.querySelector("mask[id$='-sign'] path")?.getAttribute("stroke")).toBe("#000");
    expect(disc?.parentElement?.getAttribute("mask")).toContain("-sign)");
    // Nothing of the picture reaches under the badge.
    const picture = svg.querySelector("g[mask$='-clear-badge)']");
    expect(picture?.childElementCount).toBeGreaterThan(0);
    for (const mark of svg.querySelectorAll("[data-part='mark']")) {
      expect(picture?.contains(mark)).toBe(true);
    }
  });
});

describe("a badge", () => {
  const paint = (node: React.ReactElement) =>
    svgOf(node).querySelector("[data-part='badge'] circle")?.getAttribute("fill") ?? "";

  it.each([14, 48])("stands against the surface in either theme at %i pixels", (size) => {
    const brightness = (hex: string) => channels(hex).reduce((sum, value) => sum + value, 0);
    const [light, dark] = (["light", "dark"] as const).map((theme) =>
      brightness(paint(<MailAlertIcon size={size} theme={theme} tone="color" />)),
    );
    expect(light).toBeLessThan(dark);
  });

  it.each([14, 48])("takes the text colour when asked at %i pixels", (size) => {
    expect(paint(<MailAlertIcon size={size} color="currentColor" />)).toBe("currentColor");
  });
});

// An app's state colours live in its style sheet, so an icon has to be able to take them.
describe("an icon in the text colour", () => {
  const icon = () => svgOf(<CalendarIcon color="currentColor" theme="dark" />);

  it("paints the glass and the back shape with it", () => {
    const svg = icon();
    expect(backColors(svg)).toEqual(["currentColor", "currentColor"]);
    expect(glassStops(svg).map((stop) => stop.color)).toEqual(["currentColor", "currentColor"]);
    expect(svg.outerHTML).not.toMatch(/NaN|undefined/);
  });

  it("keeps the back shape fainter than the glass, so both still show", () => {
    const svg = icon();
    const back = [...svg.querySelectorAll("linearGradient[id$='-back'] stop")].map((stop) =>
      Number(stop.getAttribute("stop-opacity")),
    );
    for (const [i, glass] of glassStops(svg).entries()) {
      expect(back[i]).toBeLessThan(glass.opacity);
      expect(back[i]).toBeGreaterThan(0.3);
    }
  });

  it("cuts its marks in the tone of the surface", () => {
    const mark = icon().querySelector("[data-part='mark'] circle")?.getAttribute("fill");
    expect(mark).toBe("#141414");
  });
});
