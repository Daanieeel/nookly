import type { CSSProperties, ReactNode } from "react";
import { cn } from "@nookly/ui/lib/utils";
import { StatusIcon } from "../app/status-icon";
import {
  Briefing,
  LabelChip,
  MetaChip,
  ProgressRing,
  TONE_COLORS,
  coverStyle,
  HeaderButton,
} from "./parts";
import { NoteBody } from "./pages-desktop";
import { Mascot, type Stage } from "./stage-views";
import {
  TAssignments,
  TChevronDown,
  TDecks,
  TDots,
  TFilter,
  TFeather,
  TPlay,
  TPlus,
  TSchool,
  TSearch,
  TSliders,
  TSemesters,
} from "./touch-icons";

/// The big title of a page on a touch screen, with its count, and what the page offers
/// beside it.
function PageTitle({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 px-5 pt-5 pb-3">
      <h2 className="text-[26px] font-semibold">
        {title}
        {count !== undefined && (
          <span className="ml-2.5 align-middle text-base font-normal text-muted-foreground">
            {count}
          </span>
        )}
      </h2>
      <span className="ml-auto flex items-center gap-2">{children}</span>
    </div>
  );
}

/// The two buttons beside a list's title.
function ListButtons({ t, primary }: { t: Stage; primary?: string }) {
  return (
    <>
      <HeaderButton className="h-10 px-4 text-sm [&_svg]:size-4.5">
        <TFilter />
        {t.tasksPage.filter}
      </HeaderButton>
      {primary === undefined ? (
        <HeaderButton className="h-10 px-4 text-sm [&_svg]:size-4.5">
          <TSliders />
          {t.tasksPage.display}
        </HeaderButton>
      ) : (
        <HeaderButton primary className="h-10 px-4 text-sm [&_svg]:size-4.5">
          <TPlus />
          {primary}
        </HeaderButton>
      )}
    </>
  );
}

const ESTIMATE =
  "inline-flex h-5 items-center rounded-md border border-border px-1.5 text-xs font-medium";

/// The Tasks board of the iPad: a column for each status, a card for each task.
export function TabletTasks({ t }: { t: Stage }) {
  const p = t.tasksPage;
  const total = p.groups.reduce((sum, group) => sum + group.items.length, 0);
  return (
    <div className="flex h-full flex-col">
      <PageTitle title={p.title} count={total + 14}>
        <ListButtons t={t} />
        <HeaderButton primary className="h-10 px-4 text-sm [&_svg]:size-4.5">
          <TPlus />
          {p.newTask}
        </HeaderButton>
      </PageTitle>
      <div className="flex min-h-0 flex-1 gap-4 overflow-hidden px-5 pt-2">
        {p.groups.map((group) => (
          <div key={group.name} className="flex w-72 shrink-0 flex-col gap-2">
            <span className="flex h-9 items-center gap-2 text-base font-medium">
              <StatusIcon status={group.status} size={18} />
              {group.name}
              <span className="font-normal text-muted-foreground">{group.items.length}</span>
            </span>
            {group.items.slice(0, 6).map((item) => (
              <div
                key={item.key}
                className="flex flex-col gap-2 rounded-xl border border-border bg-background p-3.5 shadow-xs"
              >
                <span className="flex items-start gap-2.5 text-base/snug">
                  <StatusIcon status={group.status} size={20} />
                  {item.title}
                </span>
                <span className="flex flex-wrap items-center gap-2 pl-7 text-sm text-muted-foreground">
                  {item.key}
                  <span className={cn(item.soon && "text-caution")}>
                    {item.soon ? item.left : item.due.replace(/^\w+, /, "")}
                  </span>
                  {item.label && <LabelChip {...item.label} />}
                  <span className={ESTIMATE}>{item.estimate}</span>
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/// A course's card on a touch screen: a soft cover, its name and key, what is next and how its
/// work stands.
function TouchCourse({
  t,
  course,
}: {
  t: Stage;
  course: Stage["coursesPage"]["semesters"][number]["courses"][number];
}) {
  const p = t.coursesPage;
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-md">
      <div className="relative h-14" style={coverStyle(course.cover, true)}>
        <TSchool className="absolute right-3 bottom-2 size-5 text-foreground/60" />
      </div>
      <div className="flex flex-col gap-2 p-3.5 text-[15px]">
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate font-medium">{course.title}</span>
          <span className="shrink-0 text-sm text-muted-foreground">{course.key}</span>
        </span>
        <span className="truncate text-muted-foreground">
          {p.nextLabel} {course.next}
        </span>
        <span className="flex items-center gap-2 text-muted-foreground">
          <ProgressRing done />
          <span className="truncate">
            {p.assignments} {course.assignments.done} · {p.dueLabel} {course.assignments.due}
          </span>
        </span>
        <span className="flex items-center gap-2 text-muted-foreground">
          <ProgressRing done={course.exams.done !== "0/1"} />
          <span className="truncate">
            {p.exams} {course.exams.done} · {p.nextExam} {course.exams.next}
          </span>
        </span>
      </div>
    </div>
  );
}

/// The Courses page on touch: its title, and the semester with its cards two to a row.
export function TabletCourses({ t, columns = 2 }: { t: Stage; columns?: 1 | 2 }) {
  const p = t.coursesPage;
  const active = p.semesters.filter((semester) => semester.courses.length > 0);
  return (
    <div className="flex h-full flex-col">
      <PageTitle title={p.title} count={13}>
        <HeaderButton className="h-10 px-4 text-sm [&_svg]:size-4.5">
          <TFilter />
          {p.filter}
        </HeaderButton>
        {columns === 2 && (
          <HeaderButton primary className="h-10 px-4 text-sm [&_svg]:size-4.5">
            <TPlus />
            {p.newCourse}
          </HeaderButton>
        )}
      </PageTitle>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-5 pt-2">
        {active.map((semester) => (
          <div key={semester.name} className="flex flex-col gap-3">
            <span className="flex items-center gap-2.5 text-base font-medium">
              <TChevronDown className="size-4 text-muted-foreground" />
              <TSemesters className="size-5 text-muted-foreground" />
              {semester.name}
              <span className="font-normal text-muted-foreground">{semester.count}</span>
            </span>
            <div className={cn("grid gap-4", columns === 2 ? "grid-cols-2" : "grid-cols-1")}>
              {semester.courses.map((course) => (
                <TouchCourse key={course.key} t={t} course={course} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/// The note on the iPad: its key and Space over the title, then the editor at the iPad's size.
export function TabletNote({ t }: { t: Stage }) {
  const n = t.notePage;
  return (
    <div className="flex h-full flex-col gap-5 overflow-hidden px-5 pt-5">
      <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
        {n.key}
        <span className="size-2 rounded-full" style={{ background: TONE_COLORS.indigo }} />
        {t.space}
        <span className="ml-auto flex items-center gap-5 text-foreground">
          <TSearch className="size-5" />
          <TDots className="size-5" />
        </span>
      </div>
      <NoteBody t={t} big lines={12} />
    </div>
  );
}

/// A row of a touch list: the title, then what it is under it.
function TwoLine({ title, meta }: { title: string; meta: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-b border-border/70 py-3 text-base">
      <span className="truncate">{title}</span>
      <span className="flex items-center gap-2.5 text-sm text-muted-foreground">{meta}</span>
    </div>
  );
}

function TouchPanel({
  icon,
  title,
  tabs,
  children,
}: {
  icon: ReactNode;
  title: string;
  tabs: { label: string; count: number }[];
  children: ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col">
      <h3 className="flex items-center gap-2.5 pb-2 text-lg font-medium [&_svg]:size-5 [&_svg]:text-muted-foreground">
        {icon}
        {title}
      </h3>
      <div className="flex border-b border-border">
        {tabs.map((tab, i) => (
          <span
            key={tab.label}
            className={cn(
              "-mb-px flex h-10 items-center gap-1.5 border-b-2 px-3 text-base whitespace-nowrap",
              i === 0
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground",
            )}
          >
            {tab.label}
            <span className="text-muted-foreground tabular-nums">{tab.count}</span>
          </span>
        ))}
      </div>
      {children}
    </section>
  );
}

function SpaceDot({ tone }: { tone: keyof typeof TONE_COLORS }) {
  return (
    <span
      className="size-2.5 rounded-full bg-(--tone)"
      // SAFETY: `--tone` only ever receives one of `TONE_COLORS`.
      style={{ "--tone": TONE_COLORS[tone] } as CSSProperties}
    />
  );
}

/// The Dashboard on touch: the briefing at reading size, then two columns of panels, with the
/// Decks as bordered cards and the Jots as plain rows.
export function TabletDashboard({ t }: { t: Stage }) {
  const d = t.dashboard;
  return (
    <div className="flex flex-col gap-5 px-5 pt-4">
      <span className="text-sm text-muted-foreground">{t.phone.today}</span>
      <div className="flow-root">
        <Mascot size={72} className="float-right ml-4" />
        <Briefing
          greeting={t.greeting}
          text={t.briefing}
          chipIcon={null}
          className="text-[27px]/[1.4]"
        />
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-5">
        <div className="flex min-w-0 flex-col gap-5">
          <TouchPanel icon={<TAssignments />} title={d.assignments.title} tabs={d.assignments.tabs}>
            <p className="p-3 text-base text-muted-foreground">{d.assignments.empty}</p>
          </TouchPanel>
          <TouchPanel icon={<TDecks />} title={d.decks.title} tabs={[d.decks.tab]}>
            <div className="flex flex-col gap-3 pt-3">
              {d.decks.cards.slice(0, 2).map((deck) => (
                <div
                  key={deck.title}
                  className="flex items-center gap-3 rounded-xl border border-border bg-card p-3.5 shadow-md"
                >
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-base tabular-nums">
                    {deck.count}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-base">{deck.title}</span>
                    <span className="text-sm text-muted-foreground">
                      <span className="text-accent-blue">{deck.fresh}</span> {d.decks.newLabel} · 0{" "}
                      {d.decks.learning}
                    </span>
                  </span>
                  <span className="flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground">
                    <TPlay className="size-3" />
                    {deck.play}
                  </span>
                </div>
              ))}
            </div>
          </TouchPanel>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <TouchPanel icon={<TAssignments />} title={d.tasks.title} tabs={d.tasks.tabs.slice(0, 3)}>
            {d.tasks.rows.slice(0, 2).map((row) => (
              <TwoLine
                key={row.key}
                title={row.title}
                meta={
                  <>
                    {row.key}
                    <SpaceDot tone={row.tone} />
                    {row.space}
                    <span>{row.due}</span>
                  </>
                }
              />
            ))}
          </TouchPanel>
          <TouchPanel icon={<TFeather />} title={d.jots.title} tabs={[d.jots.tab]}>
            {d.jots.rows.slice(0, 3).map((row) => (
              <TwoLine
                key={row.key}
                title={row.title}
                meta={
                  <>
                    {row.key}
                    <SpaceDot tone="indigo" />
                    {t.space}
                  </>
                }
              />
            ))}
          </TouchPanel>
        </div>
      </div>
    </div>
  );
}

/// The Tasks list of the phone: grouped by status, each task with its key, due day and size
/// under the title.
export function PhoneTasks({ t }: { t: Stage }) {
  const p = t.tasksPage;
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-4 py-3">
        <h2 className="text-[28px] font-semibold">
          {p.title}
          <span className="ml-2 text-base font-normal text-muted-foreground">25</span>
        </h2>
        <span className="ml-auto flex gap-2">
          <ListButtons t={t} />
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden px-4">
        {p.groups.slice(0, 2).map((group) => (
          <div key={group.name}>
            <span className="flex h-12 items-center gap-2 text-base font-medium">
              <TChevronDown className="size-4 text-muted-foreground" />
              {group.name}
              <span className="font-normal text-muted-foreground">{group.items.length}</span>
            </span>
            {group.items.slice(0, 4).map((item) => (
              <div key={item.key} className="flex items-start gap-3 border-b border-border/70 py-3">
                <StatusIcon status={group.status} size={22} />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-[17px]/snug">{item.title}</span>
                  <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    {item.key}
                    <span className={cn(item.soon && "text-caution")}>
                      {item.soon ? item.left : item.due.replace(/^\w+, /, "")}
                    </span>
                    {item.label && <LabelChip {...item.label} />}
                    <MetaChip className="h-5 px-1.5 font-medium">{item.estimate}</MetaChip>
                  </span>
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/// The Courses page of the phone: the semester and one card under the other.
export function PhoneCourses({ t }: { t: Stage }) {
  return <TabletCourses t={t} columns={1} />;
}

const TILES = [TAssignments, TAssignments, TDecks, TFeather];

/// The phone's Home: the date over the briefing, the tiles at a glance and today's sessions,
/// each in a card.
export function PhoneHome({ t }: { t: Stage }) {
  const ph = t.phone;
  const event = t.dashboard.day.events[0];
  return (
    <div className="flex flex-col gap-5 px-4 pt-3 pb-8">
      <div className="flow-root">
        <Mascot size={52} className="float-right mt-1 ml-3" />
        <Briefing
          greeting={t.greeting}
          text={t.briefing}
          chipIcon={null}
          className="text-[22px]/[1.45]"
        />
      </div>
      <section className="flex flex-col gap-2.5">
        <h3 className="px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {ph.glance}
        </h3>
        <div className="grid grid-cols-2 gap-3">
          {ph.tiles.map((tile, i) => {
            const Glyph = TILES[i] ?? TAssignments;
            return (
              <div
                key={tile.label}
                className="flex flex-col gap-0.5 rounded-2xl border border-border bg-card p-3.5 shadow-md"
              >
                <span className="mb-2 flex items-center justify-between text-muted-foreground">
                  <span className="flex size-9 items-center justify-center rounded-xl border border-border bg-background">
                    <Glyph className="size-5" />
                  </span>
                </span>
                <span className="text-[30px]/tight font-medium tabular-nums">{tile.count}</span>
                <span className="text-[17px] font-medium">{tile.label}</span>
                <span className="text-sm text-muted-foreground">{tile.detail}</span>
              </div>
            );
          })}
        </div>
      </section>
      {event && (
        <section className="flex flex-col gap-2.5">
          <h3 className="px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {ph.todayTitle}
          </h3>
          <div className="flex gap-3 rounded-2xl border border-border bg-card p-3.5 shadow-md">
            <span className="w-1 shrink-0 rounded-full bg-accent-purple" />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-[19px]">{event.title}</span>
              <span className="truncate text-[15px] text-muted-foreground">
                {ph.session}, {event.time}, {event.place}
              </span>
            </span>
          </div>
        </section>
      )}
    </div>
  );
}
