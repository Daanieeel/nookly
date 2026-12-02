import type { ReactNode } from "react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BookIcon,
  BookmarkIcon,
  CalendarClockIcon,
  CalendarGridIcon,
  CalendarIcon,
  CardsIcon,
  ChartIcon,
  CheckSquareIcon,
  CloudOffIcon,
  ColumnsIcon,
  DashboardIcon,
  FeatherIcon,
  FileIcon,
  FileImportIcon,
  FileTimeIcon,
  GearIcon,
  type GlassIcon,
  IconChevronRight,
  IconFolder,
  IconPlus,
  IconWifi,
  NoteIcon,
  PinIcon,
  ScreenIcon,
  SearchIcon,
  SidebarLeftCollapseIcon,
  SlidersIcon,
  TrashIcon,
} from "@/components/icons";
import { Card } from "@nookly/ui/components/card";
import { Kbd, KbdGroup } from "@nookly/ui/components/kbd";
import { cn } from "@nookly/ui/lib/utils";
import type { Locale } from "@/lib/i18n";
import { PaletteMock } from "../app/palette";
import { STUDY, TONE_COLORS } from "./parts";
import { Pointer, type Point } from "./pointer";
import { Mascot, PageView, type Layout, type Stage, type View } from "./stage-views";
import {
  TAssignments,
  TBookmark,
  TCalendar,
  TChevronLeft,
  TChevronRight,
  TCourses,
  TDashboard,
  TDecks,
  TDots,
  TExams,
  TFeather,
  TFiles,
  TFolder,
  TGear,
  TGrades,
  TNotes,
  TPin,
  TPlus,
  TSearch,
  TSemesters,
  TSessions,
  TSidebarCollapse,
  TSidebarExpand,
  TSliders,
  TSplit,
  TSynced,
  TTasks,
  TTrash,
  TClose,
  TWifi,
} from "./touch-icons";

export type ShellProps = {
  view: View;
  palette: boolean;
  drawer: boolean;
  t: Stage;
  locale: Locale;
  /// Whether this layout is the one on screen. Only it draws the palette and the pointer.
  here: boolean;
  pointer: Point | null;
  pressed: boolean;
  moving: boolean;
};

/// A grey drawing in the bars is a little larger than an icon in the text colour, as it fills
/// less of its box.
const BAR_GLASS = "[&_svg[data-glass-icon]:not([data-text-icon])]:size-4.5";

/// A small ghost button of the app's bars, with its icon.
function BarIcon({ icon: Icon, className }: { icon: GlassIcon; className?: string }) {
  return (
    <span
      data-glass-group=""
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-md text-foreground [&_svg]:size-4",
        BAR_GLASS,
        className,
      )}
    >
      <Icon />
    </span>
  );
}

/// Keys written the way the app does: one cap for each.
function Keys({ keys }: { keys: string[] }) {
  return (
    <KbdGroup>
      {keys.map((key) => (
        <Kbd key={key}>{key}</Kbd>
      ))}
    </KbdGroup>
  );
}

/// The Space's folder, in its colour.
function SpaceFolder({ size = 14, color = STUDY }: { size?: number; color?: string }) {
  return <IconFolder size={size} style={{ color }} />;
}

/// The titlebar's path to the page, as the app's `Breadcrumbs` writes it: the pages that span
/// every Space by name, a module after its Space, a note after its module.
function Crumbs({ view, t, touch }: { view: View; t: Stage; touch: boolean }) {
  const crumb = (icon: ReactNode, label: string) => (
    <span
      className={cn(
        "flex min-w-0 items-center gap-1.5 px-1.5 text-sm [&_svg]:size-3.5 [&_svg]:shrink-0",
        touch && "[&_svg]:size-4",
        BAR_GLASS,
      )}
    >
      {icon}
      <span className="truncate">{label}</span>
    </span>
  );
  const space = (
    <>
      <span className="flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground">
        {touch ? <TFolder className="size-4" style={{ color: STUDY }} /> : <SpaceFolder />}
        {t.space}
      </span>
      <IconChevronRight className="size-3 shrink-0 text-muted-foreground/50" />
    </>
  );
  const glass = (Icon: GlassIcon, line: ReactNode) => (touch ? line : <Icon />);
  switch (view) {
    case "dashboard":
      return crumb(glass(DashboardIcon, <TDashboard />), t.items.dashboard);
    case "tasks":
      return (
        <>
          {space}
          {crumb(glass(CheckSquareIcon, <TTasks />), t.modules.tasks)}
        </>
      );
    case "courses":
      return (
        <>
          {space}
          {crumb(glass(BookIcon, <TCourses />), t.modules.courses)}
        </>
      );
    case "note":
      return (
        <>
          {space}
          {crumb(glass(NoteIcon, <TNotes />), t.modules.notes)}
          <IconChevronRight className="size-3 shrink-0 text-muted-foreground/50" />
          {crumb(glass(NoteIcon, <TNotes />), t.notePage.title)}
        </>
      );
  }
}

function tabTitle(view: View, t: Stage) {
  return view === "dashboard"
    ? t.items.dashboard
    : view === "tasks"
      ? t.modules.tasks
      : view === "courses"
        ? t.modules.courses
        : t.notePage.title;
}

/// The desktop window, or with `touch` the iPad's screen. The desktop: the titlebar over
/// everything, then the floating sidebar and the page beside it, as `App` lays them out.
/// The iPad: the same shell made for fingers, with the status bar and the tabs instead of the
/// window's traffic lights, and the sidebar over the page, as an upright iPad is too narrow to
/// keep it beside. With `beside` (the iPad on its side) the sidebar floats beside the page.
export function Window({
  touch,
  beside = !touch,
  layout,
  ...props
}: ShellProps & { touch: boolean; beside?: boolean; layout: Layout }) {
  const { view, drawer, t, locale, pointer, pressed } = props;
  return (
    <div
      data-pointer-root={touch ? undefined : true}
      className={cn(
        "relative flex size-full flex-col overflow-hidden bg-background",
        !touch && "rounded-xl border border-border shadow-2xl",
      )}
    >
      {touch ? (
        <>
          <div className="flex h-8 shrink-0 items-center justify-between px-7 pt-2 text-[15px] font-semibold">
            <span>
              {t.clock} <span className="ml-2 font-medium">{t.statusDate}</span>
            </span>
            <span className="flex items-center gap-2">
              <TWifi className="size-4" />
              <span className="text-[13px]">100 %</span>
              <Battery />
            </span>
          </div>
          <div className="relative flex h-14 shrink-0 items-center gap-1 px-4">
            <span
              data-tour-target="menu"
              data-glass-group=""
              className="flex size-10 items-center justify-center text-foreground"
            >
              {beside ? (
                <TSidebarCollapse className="size-5" />
              ) : (
                <TSidebarExpand className="size-5" />
              )}
            </span>
            <TChevronLeft className="mx-3 size-5" />
            <TChevronRight className="mr-3 size-5 text-muted-foreground" />
            <span data-breadcrumb className="flex min-w-0 items-center gap-1.5">
              <Crumbs view={view} t={t} touch />
            </span>
            <span className="min-w-0 flex-1" />
            <span
              data-tour-target="search"
              className="flex h-10 w-60 shrink-0 items-center gap-2.5 rounded-xl border border-border bg-background px-3 text-[15px] text-muted-foreground"
            >
              <TSearch className="size-4.5" />
              {t.search}
              <span className="ml-auto text-xs">⌘K</span>
            </span>
            <span className="flex shrink-0 items-center gap-1 pl-2 text-foreground">
              <TSynced className="mx-2 size-5.5 text-accent-green" />
              <TSplit className="mx-2 size-5.5" />
              <TGear className="mx-2 size-5.5" />
            </span>
          </div>
          <div className="flex h-11 shrink-0 items-center gap-1 border-b border-border px-3 text-[15px]">
            <span className="flex h-9 items-center gap-2 px-3 text-muted-foreground">
              {t.items.calendar}
              <TClose className="size-3.5" />
            </span>
            <span className="flex h-9 max-w-64 items-center gap-2 rounded-lg bg-card px-3">
              <span className="truncate">{tabTitle(view, t)}</span>
              <TClose className="size-3.5 shrink-0 text-muted-foreground" />
            </span>
            <span className="ml-auto flex items-center gap-4 pr-1 text-muted-foreground">
              <TSplit className="size-5" />
              <TPlus className="size-5" />
            </span>
          </div>
        </>
      ) : (
        <div className="relative flex h-11 shrink-0 items-center gap-1.5 border-b border-border bg-background pr-3 pl-[88px]">
          <span className="absolute top-1/2 left-3.5 flex -translate-y-1/2 gap-2">
            <span className="size-3 rounded-full bg-[#ff5f57]" />
            <span className="size-3 rounded-full bg-[#febc2e]" />
            <span className="size-3 rounded-full bg-[#28c840]" />
          </span>
          <span className="flex shrink-0 items-center">
            <BarIcon icon={ArrowLeftIcon} />
            <BarIcon icon={ArrowRightIcon} className="opacity-50" />
          </span>
          <span data-breadcrumb className="flex min-w-0 items-center gap-1.5">
            <Crumbs view={view} t={t} touch={false} />
          </span>
          <span className="min-w-0 flex-1" />
          <span className="flex shrink-0 items-center text-sm">
            <span className="flex h-8 items-center gap-1.5 px-2.5 font-medium">
              {t.commands}
              <Keys keys={["⇧", "⌘", "P"]} />
            </span>
            <span className="flex h-8 items-center gap-1.5 px-2.5 font-medium">
              {t.quickOpen}
              <Keys keys={["⌘", "P"]} />
            </span>
            <span
              data-tour-target="search"
              data-glass-group=""
              className="flex h-8 items-center gap-1.5 px-2.5 font-medium [&_svg]:size-4.5"
            >
              <SearchIcon />
              {t.search}
              <Keys keys={["⌘", "K"]} />
            </span>
            <BarIcon icon={CloudOffIcon} />
            {[ColumnsIcon, FileImportIcon, GearIcon].map((Icon, i) => (
              <span
                key={i}
                data-glass-group=""
                className="ml-1 flex size-7 items-center justify-center rounded-md bg-secondary text-secondary-foreground"
              >
                <Icon className="size-4.5" />
              </span>
            ))}
          </span>
        </div>
      )}
      <div className={cn("relative flex min-h-0 flex-1", beside && "gap-3 px-3 py-2")}>
        {beside && (
          <aside
            className={cn("-my-2 -ml-3 flex shrink-0 flex-col p-2 pr-0", touch ? "w-72" : "w-64")}
          >
            <SidebarList view={view} t={t} touch={touch} />
          </aside>
        )}
        <div
          className={cn(
            "relative min-w-0 flex-1 overflow-hidden bg-card",
            beside && "rounded-2xl border border-sidebar-border shadow-md",
            touch && !beside && "mx-3 mb-3 rounded-2xl border border-sidebar-border shadow-md",
          )}
        >
          <div
            key={view}
            className="h-full animate-[fade-up_0.35s_ease-out_both] motion-reduce:animate-none"
          >
            <PageView view={view} t={t} layout={layout} />
          </div>
        </div>
        {!beside && (
          <Drawer open={drawer} className="w-80 p-3">
            <SidebarList view={view} t={t} touch />
          </Drawer>
        )}
      </div>
      <PaletteLayer {...props} locale={locale} />
      <Pointer at={pointer} pressed={pressed} moving={props.moving} touch={touch} large={touch} />
    </div>
  );
}

/// The sidebar sliding in over the page, with the page dimmed behind it.
function Drawer({
  open,
  className,
  children,
}: {
  open: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <>
      <div
        className={cn(
          "absolute inset-0 z-10 bg-black/25 transition-opacity duration-300",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />
      <aside
        className={cn(
          "absolute inset-y-0 left-0 z-20 flex flex-col bg-background shadow-2xl transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
          open ? "translate-x-0" : "translate-x-[-105%]",
          className,
        )}
      >
        {children}
      </aside>
    </>
  );
}

function Battery() {
  return (
    <span className="h-3 w-6 rounded-[4px] border border-foreground/60 p-px">
      <span className="block size-full rounded-[2px] bg-foreground" />
    </span>
  );
}

/// Search over the page, as `⌘K` opens it.
function PaletteLayer({ palette, here, locale, t }: ShellProps) {
  return (
    <div
      className={cn(
        "absolute inset-0 z-30 bg-background/40 backdrop-blur-sm transition-opacity duration-300",
        palette ? "opacity-100" : "pointer-events-none opacity-0",
      )}
    >
      {palette && here && (
        <div className="mx-auto mt-20 w-[min(560px,90%)] animate-[fade-up_0.3s_ease-out_both] motion-reduce:animate-none">
          <PaletteMock
            locale={locale}
            decorative
            entities={t.palette.entities}
            space={{ name: t.space, color: STUDY, icon: "icon:Folder" }}
            otherSpace={{ name: t.spaceNames.life, color: TONE_COLORS.green, icon: "icon:Folder" }}
          />
        </div>
      )}
    </div>
  );
}

type LineIcon = (props: { className?: string }) => ReactNode;

type RowSpec = {
  /// The glass drawing the desktop gives the row, and the line one the iPad and iPhone give it.
  glass: GlassIcon;
  line: LineIcon;
  label: string;
  /// What the tour clicks on this row to open the page.
  target?: string;
  /// The page this row stands for.
  page?: View;
  trailing?: ReactNode;
  chevron?: boolean;
};

/// The sidebar as `AppSidebar` draws it: the mascot's card with the day, the customize
/// button, the pages that span every Space, the active Space's name over its modules, the hint
/// to swipe between Spaces, then the bottom row with the Spaces.
function SidebarList({ view, t, touch }: { view: View; t: Stage; touch: boolean }) {
  const s = t.sidebar;
  const top: RowSpec[] = [
    {
      glass: DashboardIcon,
      line: TDashboard,
      label: t.items.dashboard,
      target: "dashboard",
      page: "dashboard",
    },
    { glass: CalendarIcon, line: TCalendar, label: t.items.calendar },
    { glass: CheckSquareIcon, line: TTasks, label: t.items.tasks, chevron: true },
    {
      glass: FileTimeIcon,
      line: TAssignments,
      label: t.items.assignments,
      trailing: s.assignmentsDue,
      chevron: true,
    },
    { glass: PinIcon, line: TPin, label: t.items.pinned },
    {
      glass: FeatherIcon,
      line: TFeather,
      label: t.items.jot,
      trailing: touch ? undefined : <Keys keys={["⌘", "J"]} />,
    },
  ];
  const m = t.modules;
  const modules: RowSpec[] = [
    {
      glass: CheckSquareIcon,
      line: TTasks,
      label: m.tasks,
      target: "tasks",
      page: "tasks",
      chevron: true,
    },
    { glass: NoteIcon, line: TNotes, label: m.notes, target: "notes", page: "note" },
    { glass: FeatherIcon, line: TFeather, label: m.jots },
    { glass: BookIcon, line: TCourses, label: m.courses, target: "courses", page: "courses" },
    { glass: CalendarGridIcon, line: TSemesters, label: m.semesters },
    { glass: ScreenIcon, line: TSessions, label: m.sessions },
    { glass: CalendarClockIcon, line: TExams, label: m.exams, trailing: s.exams },
    { glass: ChartIcon, line: TGrades, label: m.grades },
    { glass: CardsIcon, line: TDecks, label: m.decks, trailing: s.decks },
    {
      glass: FileTimeIcon,
      line: TAssignments,
      label: m.assignments,
      trailing: s.assignmentsDue,
      chevron: true,
    },
    { glass: FileIcon, line: TFiles, label: m.files },
    { glass: BookmarkIcon, line: TBookmark, label: m.bookmarks },
  ];
  return (
    <div className="flex h-full flex-col">
      <Card className={cn("mb-0 flex-row items-center gap-2.5", touch ? "p-3" : "p-2")}>
        <span className={cn("relative shrink-0", touch ? "size-10" : "size-7")}>
          <Mascot size={touch ? 48 : 36} className="absolute -top-1 -left-1" />
        </span>
        <span className={cn("flex min-w-0 flex-col gap-0.5", touch ? "text-[15px]" : "text-xs")}>
          <span className="truncate text-accent-foreground/70">{t.mascot.date}</span>
          <span className="truncate text-accent-foreground">{t.mascot.stat}</span>
        </span>
      </Card>
      <span className="flex justify-end">
        {touch ? (
          <TSliders className="m-1.5 size-5 text-muted-foreground" />
        ) : (
          <BarIcon icon={SlidersIcon} className="text-sidebar-foreground" />
        )}
      </span>
      <div className="flex flex-col gap-0.5">
        {top.map((row) => (
          <Row key={row.label} row={row} view={view} touch={touch} />
        ))}
      </div>
      <span
        data-glass-group=""
        className={cn(
          "flex items-center gap-2 px-2 font-medium text-sidebar-foreground/70",
          touch ? "mt-3 h-10 text-[15px]" : "mt-2 h-7 text-xs",
        )}
      >
        {touch ? <TFolder className="size-4.5" style={{ color: STUDY }} /> : <SpaceFolder />}
        {t.space}
        {touch && <TDots className="ml-auto size-5" />}
      </span>
      <div className={cn("flex flex-col gap-0.5", !touch && "pl-0")}>
        {modules.map((row) => (
          <Row key={row.label} row={row} view={view} touch={touch} module />
        ))}
      </div>
      <div className="mt-auto flex flex-col gap-1.5 pt-2 text-sidebar-foreground">
        {!touch && (
          <span className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
            <IconChevronRight size={10} className="rotate-180" />
            {s.swipe}
            <IconChevronRight size={10} />
          </span>
        )}
        <div className="flex items-center gap-0.5">
          {touch ? (
            <span className="flex size-9 items-center justify-center">
              <TPlus className="size-5" />
            </span>
          ) : (
            <BarIcon icon={() => <IconPlus size={16} />} />
          )}
          <SpaceTab touch={touch} color={STUDY} active />
          <SpaceTab touch={touch} color={TONE_COLORS.green} />
          <SpaceTab touch={touch} color={TONE_COLORS.orange} />
          {!touch && <span className="flex size-7 items-center justify-center text-xs">···</span>}
          <span className="mx-1 ml-auto h-4 w-px shrink-0 bg-sidebar-border" />
          {touch ? (
            <span className="flex size-9 items-center justify-center">
              <TTrash className="size-5" />
            </span>
          ) : (
            <>
              <BarIcon icon={TrashIcon} />
              <BarIcon
                icon={SidebarLeftCollapseIcon}
                className="[&_svg[data-glass-icon]:not([data-text-icon])]:size-4.75"
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/// A Space in the bottom row: its folder in its colour, filled when it is the one open.
function SpaceTab({
  touch,
  color,
  active = false,
}: {
  touch: boolean;
  color: string;
  active?: boolean;
}) {
  return (
    <span
      data-glass-group=""
      className={cn(
        "flex items-center justify-center rounded-md",
        touch ? "size-10 rounded-xl" : "size-7",
        active && "bg-sidebar-accent",
      )}
    >
      {touch ? (
        <TFolder className="size-5" style={{ color }} />
      ) : (
        <IconFolder size={15} style={{ color }} />
      )}
    </span>
  );
}

/// A sidebar row (`SidebarMenuButton`): the icon and the name, filled when it is the page.
function Row({
  row,
  view,
  touch,
  module = false,
}: {
  row: RowSpec;
  view: View;
  touch: boolean;
  module?: boolean;
}) {
  const active = row.page === view;
  const Glass = row.glass;
  const Line = row.line;
  return (
    <span
      data-tour-target={row.target}
      data-active={row.target ? active : undefined}
      // The row's icon moves while the pointer is anywhere on the row.
      data-glass-group=""
      style={module && !touch ? { paddingLeft: "1.5rem" } : undefined}
      className={cn(
        "flex items-center gap-2 text-sidebar-foreground transition-colors duration-200",
        touch ? "h-12 rounded-xl px-3 text-[17px]" : "h-8 rounded-lg p-2 text-sm",
        active && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
      )}
    >
      {touch ? <Line className="size-5.5 shrink-0" /> : <Glass className="size-5 shrink-0" />}
      <span className="min-w-0 flex-1 truncate">{row.label}</span>
      {row.trailing && (
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{row.trailing}</span>
      )}
      {row.chevron && !touch && (
        <IconChevronRight size={14} className="shrink-0 text-muted-foreground" />
      )}
    </span>
  );
}

/// How far the page slides aside on the phone, as the app's drawer does: most of the screen, up
/// to 340 points.
const PHONE_DRAWER = "min(82%, 340px)";

/// The phone app on the iPhone's screen, as the app lays it out: the sidebar sits behind the
/// page, and opening it slides the page aside, its corners round like the screen's own, with an
/// outline and a shadow onto the sidebar (`apps/mobile/src/ui/inset-page.tsx`). The status bar
/// stays where it is over both.
export function Phone(props: ShellProps) {
  const { view, drawer, t, pointer, pressed } = props;
  const title =
    view === "tasks" ? t.modules.tasks : view === "courses" ? t.modules.courses : t.phone.today;
  return (
    <div data-pointer-root className="relative size-full overflow-hidden bg-background">
      <div className="absolute inset-y-0 left-0 px-3 pt-16 pb-8" style={{ width: PHONE_DRAWER }}>
        <SidebarList view={view} t={t} touch />
      </div>
      <div
        className="absolute inset-0 flex flex-col overflow-hidden rounded-[38px] bg-card transition-[transform,box-shadow] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
        style={{
          transform: drawer ? `translateX(${PHONE_DRAWER})` : undefined,
          boxShadow: drawer
            ? "-8px 0 24px -4px rgba(0, 0, 0, 0.45), 0 0 0 1px var(--color-sidebar-border)"
            : "0 0 0 0 transparent",
        }}
      >
        <div className="h-14 shrink-0" />
        <div className="relative flex h-16 shrink-0 items-center px-4">
          <span
            data-tour-target="menu"
            data-glass-group=""
            className="flex size-11 items-center justify-center rounded-full border border-border bg-background"
          >
            <TSidebarExpand className="size-5" />
          </span>
          <span className="absolute inset-x-16 flex items-center justify-center gap-1.5 text-center text-[17px] font-semibold">
            <span className="truncate">{title}</span>
            {view === "dashboard" && <TSynced className="size-4 shrink-0 text-accent-green" />}
          </span>
          {view !== "dashboard" && (
            <span className="ml-auto flex size-11 items-center justify-center rounded-full border border-border bg-background">
              <TPlus className="size-5" />
            </span>
          )}
        </div>
        <div
          key={view}
          className="min-h-0 flex-1 animate-[fade-up_0.35s_ease-out_both] overflow-hidden motion-reduce:animate-none"
        >
          <PageView view={view} t={t} layout="phone" />
        </div>
      </div>
      <div className="absolute inset-x-0 top-0 z-10 flex h-14 items-center justify-between px-8 pt-2 text-[15px] font-semibold">
        <span>{t.clock}</span>
        <span className="h-[34px] w-[120px] rounded-full bg-black" />
        <span className="flex items-center gap-1.5">
          <IconWifi size={15} />
          <Battery />
        </span>
      </div>
      <Pointer at={pointer} pressed={pressed} touch />
    </div>
  );
}
