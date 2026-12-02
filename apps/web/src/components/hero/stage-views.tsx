import type { ComponentType, CSSProperties, ReactNode } from "react";
import { Blobatar } from "@blobatar/react";
import { happy } from "blobatar/expression";
import { cn } from "@nookly/ui/lib/utils";
import type { StageCopy } from "@/content/stage";
import { DesktopCourses, DesktopDashboard, DesktopNote, DesktopTasks } from "./pages-desktop";
import {
  PhoneCourses,
  PhoneHome,
  PhoneTasks,
  TabletCourses,
  TabletDashboard,
  TabletNote,
  TabletTasks,
} from "./pages-touch";

export type Stage = StageCopy;
export type View = "dashboard" | "tasks" | "note" | "courses";
type Icon = ComponentType<{ size?: number; className?: string }>;

/// Each Space's accent, as its chips wear it. The sorting section names three Spaces.
export const SPACE_COLORS = { studies: "#3b82f6", work: "#06b6d4", personal: "#22c55e" };
type SpaceName = keyof typeof SPACE_COLORS;

export function spaceOf(space: string): SpaceName {
  return space === "personal" ? "personal" : space === "work" ? "work" : "studies";
}

/// The mascot, as the app draws it: a blob seeded with the day, smiling.
export function Mascot({ size, className }: { size: number; className?: string }) {
  return (
    <Blobatar
      name="Day_2026-12-02"
      size={size}
      expression={happy}
      animate="always"
      className={className}
    />
  );
}

/// Which screen a page is drawn for: the desktop's, the iPad's (`tablet`, the one the sidebar
/// slides over, and `landscape`, which keeps it beside) or the iPhone's.
export type Layout = "desktop" | "landscape" | "tablet" | "phone";

/// One page of the app, drawn for the layout it is on.
export function PageView({ view, t, layout }: { view: View; t: Stage; layout: Layout }) {
  if (layout === "desktop") {
    switch (view) {
      case "dashboard":
        return <DesktopDashboard t={t} />;
      case "tasks":
        return <DesktopTasks t={t} />;
      case "note":
        return <DesktopNote t={t} />;
      case "courses":
        return <DesktopCourses t={t} />;
    }
  }
  if (layout === "phone") {
    switch (view) {
      case "dashboard":
        return <PhoneHome t={t} />;
      case "courses":
        return <PhoneCourses t={t} />;
      default:
        return <PhoneTasks t={t} />;
    }
  }
  switch (view) {
    case "dashboard":
      return <TabletDashboard t={t} />;
    case "tasks":
      return <TabletTasks t={t} />;
    case "note":
      return <TabletNote t={t} />;
    case "courses":
      return <TabletCourses t={t} />;
  }
}

/// A Dashboard panel (`TabbedPanel`): its title and tabs on one bar over a hairline, the
/// first tab picked, then its rows.
export function Panel({
  icon: Icon,
  title,
  tabs,
  children,
}: {
  icon: Icon;
  title: string;
  tabs: { label: string; count: number }[];
  children: ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <div data-glass-group="" className="flex min-w-0 items-center gap-1 border-b border-border">
        <h2 className="mr-2 flex shrink-0 items-center gap-2 text-sm font-medium">
          <Icon size={14} className="text-muted-foreground" />
          {title}
        </h2>
        {tabs.map((tab, i) => (
          <span
            key={tab.label}
            className={cn(
              "-mb-px inline-flex h-8 items-center gap-1.5 border-b-2 px-2.5 text-sm font-medium whitespace-nowrap",
              i === 0
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground",
            )}
          >
            {tab.label}
            <span data-tab-count className="font-normal text-muted-foreground tabular-nums">
              {tab.count}
            </span>
          </span>
        ))}
      </div>
      <div className="flex flex-col">{children}</div>
    </section>
  );
}

/// A panel's row: the entity's key, its icon, its title, then its Space and due date.
export function EntityRow({
  entityKey,
  title,
  icon,
  space,
  color,
  due,
}: {
  entityKey: string;
  title: string;
  icon: ReactNode;
  space: string;
  color: string;
  due: string;
}) {
  return (
    <div data-glass-group="" className="flex h-7 min-w-0 items-center gap-1 rounded-md">
      <span className="ml-1 shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
        {entityKey}
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-2 pr-2 text-sm">
        <span className="flex shrink-0 text-muted-foreground">{icon}</span>
        <span className="truncate">{title}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2 pr-2 text-xs text-muted-foreground">
        <SpaceChip name={space} color={color} />
        {due}
      </span>
    </div>
  );
}

/// The app's Space chip: the Space's colour as a dot on a tinted, outlined chip.
function SpaceChip({ name, color }: { name: string; color: string }) {
  return (
    <span
      className="flex shrink-0 items-center gap-1.5 rounded-md border border-(--space-color)/40 bg-(--space-color)/10 px-1.5 py-0.5 text-xs text-foreground"
      // SAFETY: `--space-color` only ever receives one of `SPACE_COLORS`.
      style={{ "--space-color": color } as CSSProperties}
    >
      <span className="size-2 rounded-full bg-(--space-color)" />
      {name}
    </span>
  );
}
