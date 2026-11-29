import { DndContext } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import { SidebarMenu, SidebarProvider } from "@nookly/ui/components/sidebar";
import { screen } from "@testing-library/react";
import { type ReactNode, act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Space } from "#/lib/api/types.ts";
import { MODULE_KEYS, MODULE_LABELS, type ModuleKey } from "#/lib/modules.ts";
import { useThemeStore } from "#/lib/theme.ts";
import { renderWithProviders } from "#/test/render.tsx";
import { mockCommand } from "#/test/tauri.ts";
import { ModuleRow } from "./active-space-modules.tsx";
import { GlassIconLooks } from "#/components/glass-icons.tsx";
import { SidebarCustomizeButton, SidebarNavItems, SidebarTrashButton } from "./sidebar-items.tsx";
import { SpaceIcon } from "./space-icon.tsx";

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  mockCommand("list_spaces", []);
  mockCommand("list_views", []);
  mockCommand("list_assignments_all_spaces", []);
});

function inSidebar(children: ReactNode) {
  return renderWithProviders(
    <SidebarProvider>
      <SidebarMenu>{children}</SidebarMenu>
    </SidebarProvider>,
  );
}

const glassIn = (element: Element) =>
  [...element.querySelectorAll("svg[data-glass-icon]:not([data-text-icon])")].map((svg) =>
    svg.getAttribute("data-glass-icon"),
  );

describe("the sidebar's cross Space rows", () => {
  it.each([
    [/^Dashboard/, "dashboard"],
    [/^Calendar/, "calendar"],
    [/^Tasks/, "check-square"],
    [/^Assignments/, "clipboard-check"],
    [/^Pinned/, "pin"],
    [/^Quick Jot/, "feather"],
  ])("draws %s with its glass icon, larger than a line icon", (name, icon) => {
    inSidebar(<SidebarNavItems />);
    const row = screen.getByRole("button", { name });
    expect(glassIn(row)).toEqual([icon]);
    expect(row).toHaveClass("[&>svg]:size-5");
    expect(row).not.toHaveClass("[&>svg]:size-4");
  });

  it("draws the Trash button with its glass icon", () => {
    inSidebar(<SidebarTrashButton />);
    expect(glassIn(screen.getByRole("button", { name: "Trash" }))).toEqual(["trash"]);
  });

  // The cog means the app's Settings, in the titlebar. The iPad shows sliders here too.
  it("draws Customize sidebar as sliders, not as the Settings cog", () => {
    inSidebar(<SidebarCustomizeButton />);
    const button = screen.getByRole("button", { name: "Customize sidebar" });
    const drawn = [...button.querySelectorAll("svg[data-glass-icon]")];
    expect(drawn.map((svg) => svg.getAttribute("data-glass-icon"))).toEqual(["sliders"]);
  });

  it("lists the rows with the same icons in the customize popover", async () => {
    const { user } = inSidebar(<SidebarCustomizeButton />);
    await user.click(screen.getByRole("button", { name: "Customize sidebar" }));
    expect(glassIn(await screen.findByRole("dialog", { name: "Customize sidebar" }))).toEqual([
      "dashboard",
      "calendar",
      "check-square",
      "clipboard-check",
      "pin",
      "feather",
      "trash",
    ]);
  });
});

describe("a Space's module rows", () => {
  const icons = {
    tasks: "check-square",
    notes: "note",
    jots: "feather",
    courses: "book",
    semesters: "calendar-grid",
    sessions: "screen",
    calendar: "calendar",
    exams: "calendar-clock",
    decks: "cards",
    assignments: "clipboard-check",
    files: "file",
    bookmarks: "bookmark",
    recipes: "pot",
    grades: "chart",
    moodle: "graduation-cap",
  } satisfies Record<ModuleKey, string>;

  it.each(MODULE_KEYS)("draws %s with its glass icon", (moduleKey) => {
    // SAFETY: the row reads only the space id.
    const space = { id: "space-1" } as Space;
    inSidebar(
      <DndContext>
        <SortableContext items={[moduleKey]}>
          <ModuleRow space={space} moduleKey={moduleKey} active={false} onNavigate={() => {}} />
        </SortableContext>
      </DndContext>,
    );
    const row = screen.getByRole("button", { name: new RegExp(`^${MODULE_LABELS[moduleKey]}`) });
    expect(glassIn(row)).toEqual([icons[moduleKey]]);
    expect(row).toHaveClass("[&>svg]:size-5");
  });
});

describe("a Space's icon in the sidebar", () => {
  const space = (icon: string | null) =>
    // SAFETY: the icon reads only these two fields.
    ({ icon, color: "#3b82f6" }) as Space;

  it("is a glass folder in the Space's color when none was chosen", () => {
    const { container } = renderWithProviders(<SpaceIcon space={space(null)} />);
    expect(glassIn(container)).toEqual(["folder"]);
    const bottom = container.querySelector("linearGradient[id$='-back'] stop:last-child");
    expect(bottom).toHaveAttribute("stop-color", "#3b82f6");
  });

  it("stays the chosen one", () => {
    const { container } = renderWithProviders(<SpaceIcon space={space("🎓")} />);
    expect(container).toHaveTextContent("🎓");
    expect(glassIn(container)).toEqual([]);
  });
});

describe("the sidebar's icons and the theme", () => {
  it("follow it", () => {
    // SAFETY: the icon reads only these two fields.
    const space = { icon: null, color: "#3b82f6" } as Space;
    const { container } = renderWithProviders(
      <GlassIconLooks>
        <SpaceIcon space={space} />
      </GlassIconLooks>,
    );
    const theme = () =>
      container.querySelector("[data-glass-icon]")?.getAttribute("data-glass-theme");
    act(() => useThemeStore.setState({ theme: "dark" }));
    expect(theme()).toBe("dark");
    act(() => useThemeStore.setState({ theme: "light" }));
    expect(theme()).toBe("light");
  });
});
