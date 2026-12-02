import type { CSSProperties, ReactNode } from "react";
import {
  BookmarkIcon,
  CalendarClockIcon,
  CalendarGridIcon,
  CardsIcon,
  FileIcon,
  FileTimeIcon,
  IconBolt,
  IconChevronDown,
  IconChevronRight,
  IconFileTime,
  IconFilter,
  IconPlayerPlayFilled,
  IconPlus,
  IconRepeat,
  IconSchool,
  NoteIcon,
  SlidersIcon,
  StackIcon,
  CheckSquareIcon,
  IconCards,
  IconTargetArrow,
} from "@/components/icons";
import { cn } from "@nookly/ui/lib/utils";
import { StatusIcon } from "../app/status-icon";
import {
  HeaderButton,
  LabelChip,
  MetaChip,
  ProgressRing,
  TONE_COLORS,
  coverStyle,
  Briefing,
} from "./parts";
import { EntityRow, Mascot, Panel, type Stage } from "./stage-views";

/// A glass drawing in a page's header or row: they sit a little larger than a Tabler icon.
const GLASS = "[&_svg[data-glass-icon]:not([data-text-icon])]:size-4.5";

/// The titlebar of a page, as the desktop's `PageHeader` draws it: the module's icon, its name,
/// then what the page offers on the right.
function PageHeader({
  icon,
  title,
  left,
  children,
}: {
  icon: ReactNode;
  title: string;
  left?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div
      data-glass-group=""
      className={cn("flex h-14 shrink-0 items-center gap-3 border-b border-border px-4", GLASS)}
    >
      <span className="flex items-center gap-2 text-sm font-medium [&_svg]:size-4">
        {icon}
        {title}
      </span>
      {left}
      <span className="ml-auto flex items-center gap-2">{children}</span>
    </div>
  );
}

/// The Tasks list as the desktop groups it: one band per status with its count, then a row
/// each with the due date, the time left, the key, the title and its labels.
export function DesktopTasks({ t }: { t: Stage }) {
  const p = t.tasksPage;
  return (
    <div className="@container flex h-full flex-col text-sm">
      <PageHeader
        icon={<CheckSquareIcon />}
        title={p.title}
        left={
          <span className="hidden items-center gap-1.5 text-sm text-muted-foreground @xl:flex [&_svg]:size-4">
            <StackIcon />
            {p.presets}
          </span>
        }
      >
        <HeaderButton>
          <IconFilter />
          {p.filter}
        </HeaderButton>
        <HeaderButton>
          <SlidersIcon />
          {p.display}
        </HeaderButton>
        <HeaderButton primary>
          <IconPlus />
          {p.newTask}
        </HeaderButton>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-hidden">
        {p.groups.map((group) => (
          <div key={group.name}>
            <div className="flex h-9 items-center gap-2 border-b border-border bg-muted/50 px-3 font-medium">
              <IconChevronDown size={12} className="text-muted-foreground" />
              <StatusIcon status={group.status} size={16} />
              {group.name}
              <span className="font-normal text-muted-foreground tabular-nums">
                {group.items.length}
              </span>
            </div>
            {group.items.map((item) => (
              <div
                key={item.key}
                data-glass-group=""
                className="flex h-11 items-center gap-3 border-b border-border/60 px-4"
              >
                <StatusIcon status={group.status} size={16} />
                <span className="w-32 shrink-0 truncate">{item.due}</span>
                <span
                  className={cn(
                    "hidden w-20 shrink-0 truncate @3xl:block",
                    item.soon ? "text-caution" : "text-muted-foreground",
                  )}
                >
                  {item.left}
                </span>
                <span className="w-14 shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                  {item.key}
                </span>
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate",
                    group.status === "done" && "text-muted-foreground",
                  )}
                >
                  {item.title}
                </span>
                {item.repeat && <IconRepeat size={14} className="shrink-0 text-muted-foreground" />}
                <MetaChip className="hidden @2xl:inline-flex">
                  <IconBolt size={12} className="text-muted-foreground" />
                  {item.estimate}
                </MetaChip>
                {item.label && <LabelChip {...item.label} />}
                <span className="hidden w-12 shrink-0 text-right text-xs text-muted-foreground @3xl:block">
                  {p.created}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/// Courses, grouped by semester: the active one open, with a card for each course under
/// its coloured cover, the others folded.
export function DesktopCourses({
  t,
  soft = false,
  columns = 3,
}: {
  t: Stage;
  soft?: boolean;
  columns?: 2 | 3;
}) {
  const p = t.coursesPage;
  return (
    <div className="@container flex h-full flex-col gap-4 px-6 pt-6">
      <div className="flex items-center gap-3">
        <h2 className="text-xl font-semibold">{p.title}</h2>
        <span className="ml-auto flex items-center gap-2">
          <HeaderButton>
            <IconFilter />
            {p.filter}
          </HeaderButton>
          <HeaderButton className="hidden w-36 justify-between font-normal @2xl:inline-flex">
            {p.sort}
            <IconChevronDown size={14} className="text-muted-foreground" />
          </HeaderButton>
          <HeaderButton primary>
            <IconPlus />
            {p.newCourse}
          </HeaderButton>
        </span>
      </div>
      {p.semesters.map((semester) => (
        <div key={semester.name} className="flex flex-col gap-4">
          <div
            data-glass-group=""
            className={cn(
              "flex h-12 items-center gap-2.5 rounded-lg bg-muted/50 px-4 text-sm",
              GLASS,
            )}
          >
            {semester.courses.length > 0 ? (
              <IconChevronDown size={12} className="text-muted-foreground" />
            ) : (
              <IconChevronRight size={12} className="text-muted-foreground" />
            )}
            <CalendarGridIcon />
            <span className="truncate font-semibold whitespace-nowrap">{semester.name}</span>
            <span className="text-muted-foreground tabular-nums">{semester.count}</span>
            {semester.active && (
              <span className="rounded-sm bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                {p.active}
              </span>
            )}
            <span className="hidden truncate text-muted-foreground @xl:inline">
              {semester.range}
            </span>
          </div>
          {semester.courses.length > 0 && (
            <div className={cn("grid gap-4", columns === 2 ? "grid-cols-2" : "grid-cols-3")}>
              {semester.courses.map((course) => (
                <CourseCard key={course.key} t={t} course={course} soft={soft} />
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function CourseCard({
  t,
  course,
  soft,
}: {
  t: Stage;
  course: Stage["coursesPage"]["semesters"][number]["courses"][number];
  soft: boolean;
}) {
  const p = t.coursesPage;
  return (
    <div
      data-glass-group=""
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-md",
        GLASS,
      )}
    >
      <div className="relative h-14" style={coverStyle(course.cover, soft)}>
        <IconSchool size={20} className="absolute right-3 bottom-2" />
      </div>
      <div className="flex flex-col gap-2 p-3.5 text-sm">
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate font-medium">{course.title}</span>
          <span className="shrink-0 font-mono text-xs text-muted-foreground">{course.key}</span>
        </span>
        <span className="flex items-center gap-2 text-muted-foreground">
          <CalendarClockIcon />
          {p.nextLabel} {course.next}
        </span>
        <span className="flex items-center gap-2 text-muted-foreground">
          <FileTimeIcon />
          <ProgressRing done />
          <span className="truncate">
            {p.assignments} {course.assignments.done} · {p.dueLabel} {course.assignments.due}
          </span>
        </span>
        <span className="flex items-center gap-2 text-muted-foreground">
          <BookmarkIcon />
          <ProgressRing done={course.exams.done !== "0/1"} />
          <span className="truncate">
            {p.exams} {course.exams.done} · {p.nextExam} {course.exams.next}
          </span>
        </span>
        {course.sequel && (
          <MetaChip className="h-7 self-start text-muted-foreground">
            → {p.sequelOf} {course.sequel}
          </MetaChip>
        )}
      </div>
    </div>
  );
}

const KEYWORDS = /\b(fn|if|return|let|mut|while|else)\b/;
const CALLS = /\b(merge_sort|len|split_off|take|push|extend_from_slice)\b/;
const TYPES = /\b(Vec|i32)\b/;
const NAMES = /\b(mid|right|left|i|j|v)\b/;

const CODE = [
  "fn merge_sort(v: &mut Vec<i32>) {",
  "    if v.len() <= 1 { return; }",
  "    let mid = v.len() / 2;",
  "    let mut right = v.split_off(mid);",
  "    merge_sort(v);",
  "    merge_sort(&mut right);",
  "    let left = std::mem::take(v);",
  "    let (mut i, mut j) = (0, 0);",
  "    while i < left.len() && j < right.len() {",
  "        if left[i] <= right[j] { v.push(left[i]); i += 1; } else { v.push(right[j]); j += 1; }",
  "    }",
  "    v.extend_from_slice(&left[i..]);",
  "    v.extend_from_slice(&right[j..]);",
  "}",
];

/// A line of the sample's Rust, in the editor's colours.
function Highlighted({ line }: { line: string }) {
  return line.split(/(\b\w+\b)/).map((bit, i) => {
    const color = KEYWORDS.test(bit)
      ? "text-[#f472b6]"
      : CALLS.test(bit)
        ? "text-[#c084fc]"
        : TYPES.test(bit)
          ? "text-[#38bdf8]"
          : NAMES.test(bit)
            ? "text-[#c084fc]"
            : "";
    return (
      <span key={i} className={color}>
        {bit}
      </span>
    );
  });
}

/// The note as the editor draws it: the title, a line of text, a table, a code block with
/// its line numbers, a callout. `big` is the iPad's size.
export function NoteBody({
  t,
  big = false,
  lines = CODE.length,
}: {
  t: Stage;
  big?: boolean;
  lines?: number;
}) {
  const n = t.notePage;
  const cell = big ? "px-4 py-3.5" : "px-3 py-2.5";
  return (
    <div className={cn("flex flex-col gap-4", big ? "text-lg" : "text-sm")}>
      <h1 className={cn("font-semibold", big ? "text-4xl" : "text-3xl")}>{n.title}</h1>
      <p>
        {n.intro[0]}
        <strong>{n.intro[1]}</strong>
        {n.intro[2]}
      </p>
      <table className="w-full border-collapse border border-border text-left">
        <thead>
          <tr>
            {n.table.head.map((head, i) => (
              <th
                key={head}
                className={cn(
                  "border border-border bg-muted/40 font-semibold",
                  cell,
                  big && "text-center",
                  i === 0 && "w-[26%]",
                )}
              >
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {n.table.rows.map((row) => (
            <tr key={row[0]}>
              {row.map((value, i) => (
                <td key={i} className={cn("border border-border", cell)}>
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <h2 className={cn("font-semibold", big ? "text-3xl" : "text-2xl")}>{n.heading}</h2>
      <div className="overflow-hidden rounded-lg border border-border bg-muted/30">
        <div className="flex h-9 items-center justify-between border-b border-border bg-muted/40 px-3 font-mono text-xs text-muted-foreground">
          {n.codeTitle}
          <span className="flex items-center gap-1.5 font-sans text-sm text-foreground">
            <span className="flex size-4 items-center justify-center rounded-full bg-[#dd4a2a] text-[9px] font-bold text-white">
              R
            </span>
            Rust
            <IconChevronDown size={12} className="text-muted-foreground" />
          </span>
        </div>
        <pre className="overflow-hidden py-3 font-mono text-[13px]/[1.65]">
          {CODE.slice(0, lines).map((line, i) => (
            <div key={i} className="flex whitespace-pre">
              <span className="w-10 shrink-0 pr-3 text-right text-muted-foreground tabular-nums select-none">
                {i + 1}
              </span>
              <Highlighted line={line} />
            </div>
          ))}
        </pre>
      </div>
      <div className="rounded-lg border border-accent-green/50 bg-accent-green/10 px-4 py-3 leading-relaxed">
        <span className="mr-2">💡</span>
        {n.callout}
      </div>
    </div>
  );
}

/// The note's page: its header, the editor, and the details panel beside it.
export function DesktopNote({ t, details = true }: { t: Stage; details?: boolean }) {
  const n = t.notePage;
  const d = n.details;
  const section = (title: string, children: ReactNode, count?: number) => (
    <div className="flex flex-col gap-2 border-b border-border/60 px-4 py-3.5 text-sm">
      <span className="text-muted-foreground">
        {title}
        {count !== undefined && <span className="ml-1.5 text-xs">{count}</span>}
      </span>
      {children}
    </div>
  );
  return (
    <div className="flex h-full flex-col">
      <div
        data-glass-group=""
        className={cn(
          "flex h-12 shrink-0 items-center gap-2.5 border-b border-border px-4 text-sm",
          GLASS,
        )}
      >
        <NoteIcon />
        <span className="font-mono text-xs text-muted-foreground">{n.key}</span>
        <span className="font-medium">{n.title}</span>
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-hidden px-8 pt-6">
          <NoteBody t={t} />
        </div>
        <aside
          data-glass-group=""
          className={cn(
            "hidden w-60 shrink-0 border-l border-border",
            details && "xl:block",
            GLASS,
          )}
        >
          {section(
            d.labels,
            <span className="self-start">
              <LabelChip name={d.label} tone="red" />
            </span>,
            1,
          )}
          {section(
            d.attachments,
            <span className="flex items-center gap-2">
              <IconPlus size={14} />
              {d.attach}
            </span>,
          )}
          {section(
            d.mentioned,
            <>
              <span className="text-xs text-muted-foreground">{d.file}</span>
              <span className="flex items-center gap-2">
                <FileIcon />
                <span className="shrink-0 font-mono text-xs whitespace-nowrap text-muted-foreground">
                  FIL-1
                </span>
                <span className="truncate">{d.fileName}</span>
              </span>
            </>,
            1,
          )}
          {section(d.mentionedIn, <span className="text-muted-foreground">{d.nothing}</span>)}
          {section(
            d.relationships,
            <>
              <span className="flex items-center gap-2">
                <IconPlus size={14} />
                {d.link}
              </span>
              <span className="text-xs text-muted-foreground">{d.course}</span>
              <span className="flex items-center gap-2">
                <IconSchool size={14} />
                <span className="shrink-0 font-mono text-xs whitespace-nowrap text-muted-foreground">
                  CRS-9
                </span>
                <span className="truncate">{d.courseName}</span>
              </span>
            </>,
            1,
          )}
        </aside>
      </div>
    </div>
  );
}

/// A deck on the Dashboard: its card count, what it is for, what is left to learn, and the
/// button that starts learning.
function DeckCard({
  t,
  deck,
  space,
}: {
  t: Stage;
  deck: Stage["dashboard"]["decks"]["cards"][number];
  space: string;
}) {
  const d = t.dashboard.decks;
  return (
    <div
      data-glass-group=""
      className="relative flex flex-col gap-1.5 rounded-xl border border-border bg-card p-3 pb-4 shadow-md"
    >
      <span className="mb-1 flex size-10 items-center justify-center rounded-lg border border-border bg-background text-sm font-medium tabular-nums">
        {deck.count}
      </span>
      <span className="font-medium">{deck.title}</span>
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground [&_svg]:size-3.5">
        <CardsIcon />
        <span className="truncate">{deck.exam}</span>
      </span>
      <span className="flex gap-3 text-xs text-muted-foreground">
        <span>
          <span className="text-accent-blue">{deck.fresh}</span> {d.newLabel}
        </span>
        <span>0 {d.learning}</span>
        <span>0 {d.due}</span>
      </span>
      <span className="mt-1 flex h-9 items-center justify-center gap-1.5 rounded-md bg-primary bg-linear-to-b from-white/15 to-white/0 text-sm font-medium text-primary-foreground shadow-primary">
        <IconPlayerPlayFilled size={12} />
        {deck.play}
      </span>
      <span className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 rounded-md border border-(--tone)/40 bg-card px-2 py-0.5 text-xs">
        <span
          className="mr-1.5 inline-block size-2 rounded-full bg-(--tone)"
          // SAFETY: `--tone` only ever receives the Study colour.
          style={{ "--tone": TONE_COLORS.indigo } as CSSProperties}
        />
        {space}
      </span>
    </div>
  );
}

/// The hours of the day the Dashboard's calendar shows, and how tall one hour is.
const FIRST_HOUR = 11;
const LAST_HOUR = 19;
const HOUR = 56;

/// Today in the calendar: the weekday and date over the hour rows, each session in a bordered
/// card in its Space's colour.
function DayCalendar({ t }: { t: Stage }) {
  const day = t.dashboard.day;
  const hours = Array.from({ length: LAST_HOUR - FIRST_HOUR }, (_, i) => FIRST_HOUR + i);
  const y = (hour: number) => (hour - FIRST_HOUR) * HOUR;
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex h-12 items-center justify-center gap-2 border-b border-border text-sm font-medium text-accent-blue">
        {day.weekday}
        <span className="flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground">
          {day.date}
        </span>
      </div>
      <div className="relative" style={{ height: y(LAST_HOUR) }}>
        {hours.map((hour) => (
          <div
            key={hour}
            className="absolute inset-x-0 flex border-t border-border/70 first:border-t-0"
            style={{ top: y(hour), height: HOUR }}
          >
            <span className="w-14 shrink-0 -translate-y-2 px-1.5 text-right text-xs text-muted-foreground tabular-nums">
              {`${hour}:00`}
            </span>
          </div>
        ))}
        {day.events.map((event) => (
          <div
            key={event.time}
            className="absolute right-1.5 left-14 flex flex-col overflow-hidden rounded-lg border-2 border-accent-purple bg-accent-purple/10 px-2 py-1 text-xs text-foreground"
            style={{ top: y(event.start) + 1, height: (event.end - event.start) * HOUR - 2 }}
          >
            <span className="flex min-w-0 items-center gap-1 font-medium">
              <span className="truncate">{event.title}</span>
            </span>
            <span className="truncate">{event.course}</span>
            <span className="truncate">{event.time}</span>
            <span className="truncate">{event.place}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

/// What a Dashboard panel shows when its tab has nothing in it.
function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="flex h-24 items-start gap-2 px-3 pt-3 text-sm text-muted-foreground">
      <span className="mt-0.5 flex size-4 items-center justify-center rounded-full bg-muted-foreground/60 text-[8px] text-background">
        ••
      </span>
      {children}
    </p>
  );
}

/// The Dashboard as the desktop draws it (`DashboardView`): the briefing with the mascot in
/// the page's corner, then two columns, the tabbed panels on the left and today's calendar on
/// the right.
export function DesktopDashboard({ t }: { t: Stage }) {
  const d = t.dashboard;
  return (
    <div className="flex flex-col gap-3 px-6 pt-5 sm:px-8 sm:pt-6">
      <div className="flow-root">
        <Mascot size={88} className="float-right -mt-2 ml-4" />
        <Briefing
          greeting={t.greeting}
          text={t.briefing}
          chipIcon={<IconFileTime size={14} className="text-muted-foreground" />}
        />
      </div>
      <div className="grid grid-cols-1 gap-x-8 gap-y-5 pt-2 xl:grid-cols-[3fr_2fr]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel icon={IconFileTime} title={d.assignments.title} tabs={d.assignments.tabs}>
            <Empty>{d.assignments.empty}</Empty>
          </Panel>
          <Panel icon={IconTargetArrow} title={d.tasks.title} tabs={d.tasks.tabs}>
            {d.tasks.rows.map((row) => (
              <EntityRow
                key={row.key}
                entityKey={row.key}
                title={row.title}
                space={row.space}
                color={TONE_COLORS[row.tone]}
                due={row.due}
                icon={<StatusIcon status={row.status} size={16} />}
              />
            ))}
          </Panel>
          <Panel icon={IconCards} title={d.decks.title} tabs={[d.decks.tab]}>
            <div className="grid grid-cols-2 gap-4 pt-1">
              {d.decks.cards.map((deck) => (
                <DeckCard key={deck.title} t={t} deck={deck} space={t.space} />
              ))}
            </div>
          </Panel>
        </div>
        <div className="hidden xl:block">
          <DayCalendar t={t} />
        </div>
      </div>
    </div>
  );
}
