import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TooltipProvider } from "@nookly/ui/components/tooltip";
import { Features, Privacy } from "./home/sections";
import { HeroStage } from "./hero/stage";
import { IconSun, SiteIconLooks } from "./icons";

afterEach(() => {
  cleanup();
  document.documentElement.classList.remove("dark");
});

const SOURCE = join(import.meta.dirname, "..");

const sources = readdirSync(SOURCE, { recursive: true, encoding: "utf8" }).filter(
  (file) => /\.tsx?$/.test(file) && !file.includes(".test."),
);

const themeOf = (container: Element, name: string) =>
  container.querySelector(`[data-glass-icon="${name}"]`)?.getAttribute("data-glass-theme");

describe("the website's icons", () => {
  it("take nothing from any other icon library", () => {
    const borrowed = sources.filter((file) =>
      /from "(@tabler\/icons-react|lucide-react|react-icons|@heroicons|@phosphor-icons|@radix-ui\/react-icons)/.test(
        readFileSync(join(SOURCE, file), "utf8"),
      ),
    );
    expect(borrowed).toEqual([]);
  });

  it("draws the app mock's sidebar and titlebar in glass, as the desktop does", () => {
    const { container } = render(
      <SiteIconLooks>
        <TooltipProvider>
          <HeroStage locale="en" />
        </TooltipProvider>
      </SiteIconLooks>,
    );
    const drawings = [
      "dashboard",
      "check-square",
      "file-time",
      "book",
      "cloud-off",
      "trash",
      "sidebar-left-collapse",
      "search",
      "gear",
    ];
    for (const name of drawings) {
      expect(container.querySelector(`[data-glass-icon="${name}"]`), name).not.toBeNull();
    }
    // As small as in the app, so without the slow light effects there too.
    expect(container.querySelector("[data-glass-icon] filter")).toBeNull();
    expect(container.querySelector(".tabler-icon")).toBeNull();
    // The cog is the titlebar's Settings alone; sliders customize the sidebar.
    expect(container.querySelector('[data-glass-icon="gear"][data-text-icon]')).toBeNull();
    expect(container.querySelector('[data-glass-icon="sliders"]')).not.toBeNull();
  });

  it("follows the page's theme", async () => {
    const { container } = render(
      <SiteIconLooks>
        <IconSun size={20} />
      </SiteIconLooks>,
    );
    expect(themeOf(container, "sun")).toBe("light");
    await act(async () => {
      document.documentElement.classList.add("dark");
    });
    expect(themeOf(container, "sun")).toBe("dark");
  });

  it("stays dark on the always dark privacy section", () => {
    const { container } = render(
      <SiteIconLooks>
        <Privacy locale="en" />
      </SiteIconLooks>,
    );
    const themes = [...container.querySelectorAll("[data-glass-icon]")].map((svg) =>
      svg.getAttribute("data-glass-theme"),
    );
    expect(themes.length).toBeGreaterThanOrEqual(5);
    expect(new Set(themes)).toEqual(new Set(["dark"]));
  });
  it("move when hovered, on every page", () => {
    const read = (file: string) => readFileSync(join(SOURCE, file), "utf8");
    expect(read("components/root-layout.tsx")).toMatch(/<html[^>]*\sdata-glass-motion[\s>]/);
    expect(read("app/globals.css")).toContain('@import "@nookly/glass-icons/motion.css";');
  });

  it("move with the whole card they are on, not only with the icon", () => {
    const { container } = render(
      <SiteIconLooks>
        <Features locale="en" />
      </SiteIconLooks>,
    );
    const cards = [...container.querySelectorAll("article")];
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) expect(card).toHaveAttribute("data-glass-group");
  });
});
