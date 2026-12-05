import { Grid } from "../ui/Grid.tsx";
import { SessionWeek } from "./WeekCutout.tsx";
import { useIsTablet } from "../ui/pane.tsx";
import { termOptions } from "./term-options.ts";
import {
  ACADEMIC_SYSTEMS,
  ACADEMIC_SYSTEM_KEYS,
  type AcademicSystemKey,
  REGION_TERM_DATES,
  guessCurrentTerm,
  resolveTermDates,
} from "@nookly/shared/academic";
import { useEntityMenu } from "./entity-actions.tsx";
import { EntitySwipe } from "./EntitySwipe.tsx";
import {
  createCourse,
  createSessionSeries,
  DEFAULT_REPEAT,
  repeatProblem,
  type RepeatPlan,
  createSessionPage,
  createSemester,
  courseSemester,
  overrideSession,
  setCourseSemester,
  setCurrentSemester,
  updateSemester,
} from "@nookly/shared/data";
import {
  IconCalendarEvent,
  IconClock,
  IconMapPin,
  IconPlus,
  IconCalendarWeek,
  IconSchool,
  IconFeather,
  IconNotes,
} from "../ui/generated/glass-icons.tsx";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { useDb, useLocalWrite } from "../data/context.tsx";
import {
  useCourseSemester,
  useAssignments,
  useCourses,
  useExams,
  useSemester,
  useSemesters,
  useSession,
  useSessionPage,
  useSessions,
  useSpaces,
} from "../data/queries.ts";
import { Button, statusOf } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { EntityIcon } from "../ui/icons.tsx";
import { AtAGlance, DetailsPart, MainPart } from "../ui/parts.tsx";
import { PropertyList } from "../ui/Property.tsx";
import { ChoiceProperty, DayProperty, TextRow } from "../ui/property-rows.tsx";
import { Empty, Row, Section } from "../ui/Row.tsx";
import { useCloseSheet } from "../ui/sheet/route.tsx";
import { Sheet } from "../ui/sheet/Sheet.tsx";
import { OptionList } from "../ui/sheet/OptionList.tsx";
import { Text } from "../ui/Text.tsx";
import {
  ComposeFooter,
  ComposeHeader,
  ComposeLine,
  ComposeTitle,
  PillSelect,
} from "../ui/sheet/Compose.tsx";
import { CoursePill, DayPill, TimePill, YearPill } from "./ComposeForm.tsx";
import { spaceOption } from "./option-badges.tsx";
import { RepeatPill } from "./RepeatPicker.tsx";
import { useTheme } from "../ui/theme.ts";
import { semesterRange } from "./SemesterList.tsx";
import { addDays, dayLabel, hourAfter, localDay } from "./dates.ts";
import { OwnNotes } from "./PageEditor.tsx";

/// Sessions, semesters and grades: what a student plans and is graded on.

// --- sessions -------------------------------------------------------------------------

/// A session's own day, time and place, changed for this one session. Whole series are
/// edited on the computer.
export function SessionDetail({ id, readOnly }: { id: string; readOnly: boolean }) {
  const theme = useTheme();
  const muted = theme.colors.mutedForeground;
  const router = useRouter();
  const tablet = useIsTablet();
  const { data: session } = useSession(id);
  const patch = useLocalWrite((db, p: Parameters<typeof overrideSession>[2]) =>
    overrideSession(db, id, p),
  );
  const cancel = useLocalWrite((db, cancelled: boolean) => overrideSession(db, id, { cancelled }));
  if (!session) return null;
  const properties = (
    <PropertyList>
      <DayProperty
        icon={<IconCalendarEvent size={20} color={muted} />}
        label="Day"
        clearable={false}
        value={session.date}
        readOnly={readOnly}
        onChange={(date) => date && patch.mutate({ date })}
      />
      <DayProperty
        icon={<IconClock size={20} color={muted} />}
        label="Starts"
        mode="time"
        clearable={false}
        value={session.startTime}
        readOnly={readOnly}
        onChange={(startTime) => startTime && patch.mutate({ startTime })}
      />
      <DayProperty
        icon={<IconClock size={20} color={muted} />}
        label="Ends"
        mode="time"
        clearable={false}
        value={session.endTime}
        readOnly={readOnly}
        onChange={(endTime) => endTime && patch.mutate({ endTime })}
      />
      <TextRow
        icon={<IconMapPin size={20} color={muted} />}
        label="Where"
        value={session.location}
        readOnly={readOnly}
        placeholder="Add location"
        onSave={(location) => patch.mutate({ location })}
      />
    </PropertyList>
  );
  return (
    <>
      <AtAGlance>{properties}</AtAGlance>
      <MainPart>
        <SessionNotes
          value={session.notes}
          readOnly={readOnly}
          onSave={(notes) => patch.mutate({ notes })}
        />
        {/* Where it sits in its week, the desktop's cutout (6.10). */}
        {tablet ? <SessionWeek id={id} day={session.date} startTime={session.startTime} /> : null}
        <SessionPages sessionId={id} readOnly={readOnly} />
      </MainPart>
      <DetailsPart>
        <View className="gap-4">
          {session.courseTitle && session.courseId ? (
            <Section>
              <Row
                title={session.courseTitle}
                subtitle="Course"
                icon={<EntityIcon type="course" />}
                onPress={() => router.push(`/entity/${session.courseId}`)}
              />
            </Section>
          ) : null}
          {session.templateId ? (
            <Text tone="muted">
              Part of a weekly series. A change here is for this session only; edit the whole series
              on your computer.
            </Text>
          ) : null}
          {session.cancelled ? <Text tone="caution">Cancelled</Text> : null}
          {properties}
          {patch.error ? <Text tone="destructive">{patch.error.message}</Text> : null}
          {!readOnly ? (
            <View className="items-start">
              <Button
                label={session.cancelled ? "Bring Back" : "Cancel This Session"}
                variant="ghost"
                status={statusOf(cancel)}
                errorLabel="Couldn't change it"
                onPress={() => cancel.mutate(!session.cancelled)}
              />
            </View>
          ) : null}
        </View>
      </DetailsPart>
    </>
  );
}

/// What was said or set for one session, written in the page itself.
function SessionNotes({
  value,
  readOnly,
  onSave,
}: {
  value: string | null;
  readOnly: boolean;
  onSave: (text: string | null) => void;
}) {
  const [text, setText] = useState(value ?? "");
  useEffect(() => setText(value ?? ""), [value]);
  return (
    <Field
      label="Notes for this session"
      multiline
      editable={!readOnly}
      placeholder="Notes for this session…"
      value={text}
      onChangeText={setText}
      onEndEditing={() => text !== (value ?? "") && onSave(text.trim() || null)}
    />
  );
}

/// New Session, as Linear's compose sheet (D65): its title and where, then its course,
/// day and times as pills. A weekly series is made on the computer.
export function NewSessionScreen({
  spaceId,
  courseId,
  date: day,
  start: from,
}: {
  spaceId?: string;
  courseId?: string;
  /// The day and time a finger rested on the calendar's hours.
  date?: string;
  start?: string;
}) {
  const router = useRouter();
  const close = useCloseSheet();
  const { data: spaces = [] } = useSpaces();
  const [chosen, setChosen] = useState<string | null>(spaceId ?? null);
  const space = chosen ?? spaces[0]?.id ?? null;
  const [course, setCourse] = useState<string | null>(courseId ?? null);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(day ?? localDay());
  const [start, setStart] = useState(from ?? "10:00");
  const [end, setEnd] = useState(from ? hourAfter(from, 90) : "11:30");
  const [where, setWhere] = useState("");
  const [repeat, setRepeat] = useState<RepeatPlan>(DEFAULT_REPEAT);
  const create = useLocalWrite(async (db, _: undefined) => {
    if (!space) throw new Error("Make a Space first.");
    if (!course) throw new Error("Pick a course for the session.");
    const [first] = await createSessionSeries(
      db,
      space,
      {
        title: title.trim(),
        courseId: course,
        date,
        startTime: start,
        endTime: end,
        location: where.trim() || null,
      },
      repeat,
    );
    return first;
  });
  const problem = end <= start ? "Ends after it starts" : repeatProblem(date, repeat);
  const canSend = space !== null && course !== null && !problem && !create.isPending;
  return (
    <View className="gap-1">
      <ComposeHeader
        sendLabel="Create Session"
        canSend={canSend}
        onSend={() =>
          create.mutate(undefined, {
            onSuccess: (id) => close(() => router.push(`/entity/${id}`)),
          })
        }
        context={
          spaceId ? null : (
            <PillSelect
              label="Space"
              value={space}
              options={spaces.map(spaceOption)}
              onChange={(id) => {
                setChosen(id);
                setCourse(null);
              }}
            />
          )
        }
      />
      <ComposeTitle
        label="Session title"
        value={title}
        onChangeText={setTitle}
        placeholder="Lecture 1"
      />
      <ComposeLine
        label="Where"
        icon={IconMapPin}
        value={where}
        onChangeText={setWhere}
        placeholder="Add a place"
      />
      {problem || create.error ? (
        <Text tone="destructive" variant="small">
          {problem ?? create.error?.message}
        </Text>
      ) : null}
      <ComposeFooter>
        {space ? <CoursePill spaceId={space} value={course} onChange={setCourse} /> : null}
        <DayPill label="Day" value={date} clearable={false} onChange={(d) => d && setDate(d)} />
        <TimePill label="Starts" value={start} onChange={(t) => t && setStart(t)} />
        <TimePill label="Ends" value={end} onChange={(t) => t && setEnd(t)} />
        <RepeatPill value={repeat} onChange={setRepeat} />
      </ComposeFooter>
    </View>
  );
}

// --- semesters ------------------------------------------------------------------------

/// A semester: its dates, whether it is the current one, its notes and its courses.
export function SemesterDetail({ id, readOnly }: { id: string; readOnly: boolean }) {
  const tablet = useIsTablet();
  const entityMenu = useEntityMenu();
  const theme = useTheme();
  const muted = theme.colors.mutedForeground;
  const router = useRouter();
  const { data: semester } = useSemester(id);
  const { data: courses = [] } = useCourses(semester?.entity.spaceId ?? null);
  const { data: members = [] } = useSemesterMembers(
    id,
    courses.map((c) => c.entity.id),
  );
  const update = useLocalWrite((db, patch: Parameters<typeof updateSemester>[2]) =>
    updateSemester(db, id, patch),
  );
  const current = useLocalWrite((db, _: undefined) =>
    setCurrentSemester(db, semester?.entity.spaceId ?? "", id),
  );
  if (!semester) return null;
  return (
    <>
      <MainPart>
        <OwnNotes kind="semester" ownerId={id} readOnly={readOnly} />
        <SemesterStats spaceId={semester.entity.spaceId} courseIds={members} />
        <Section title="Courses">
          {members.length === 0 ? <Empty text="No courses in this semester." /> : null}
          {tablet ? (
            // The desktop's grid of course cards (6.10).
            <Grid min={220} max={3}>
              {courses
                .filter((c) => members.includes(c.entity.id))
                .map((c) => (
                  <Pressable
                    key={c.entity.id}
                    testID="semester-course"
                    accessibilityRole="button"
                    accessibilityLabel={c.entity.title || "Untitled"}
                    onPress={() => router.push(`/entity/${c.entity.id}`)}
                    onLongPress={() => entityMenu(c.entity)}
                    className="gap-2 rounded-xl border border-border bg-card p-3 active:opacity-70"
                  >
                    <EntityIcon type="course" icon={c.entity.icon} />
                    <View className="gap-0.5">
                      <Text numberOfLines={2} className="font-medium">
                        {c.entity.title || "Untitled"}
                      </Text>
                      <Text variant="small" tone="muted" numberOfLines={1}>
                        {[c.professor, c.room].filter(Boolean).join(" · ") || c.entity.key}
                      </Text>
                    </View>
                  </Pressable>
                ))}
            </Grid>
          ) : null}
          {(tablet ? [] : courses)
            .filter((c) => members.includes(c.entity.id))
            .map((c) => (
              <View key={c.entity.id}>
                <EntitySwipe entity={c.entity}>
                  <Row
                    title={c.entity.title || "Untitled"}
                    subtitle={c.professor ?? c.entity.key}
                    icon={<EntityIcon type="course" icon={c.entity.icon} />}
                    onPress={() => router.push(`/entity/${c.entity.id}`)}
                    onLongPress={() => entityMenu(c.entity)}
                  />
                </EntitySwipe>
              </View>
            ))}
        </Section>
        {readOnly ? null : (
          <AddCourse
            semesterId={id}
            spaceId={semester.entity.spaceId}
            unassigned={courses.filter((c) => !members.includes(c.entity.id))}
          />
        )}
      </MainPart>
      <DetailsPart>
        <PropertyList>
          <DayProperty
            icon={<IconCalendarEvent size={20} color={muted} />}
            label="Starts"
            clearable={false}
            value={semester.startDate}
            readOnly={readOnly}
            onChange={(startDate) => startDate && update.mutate({ startDate })}
          />
          <DayProperty
            icon={<IconCalendarEvent size={20} color={muted} />}
            label="Ends"
            clearable={false}
            value={semester.endDate}
            readOnly={readOnly}
            onChange={(endDate) => endDate && update.mutate({ endDate })}
          />
        </PropertyList>
        {!readOnly ? (
          <View className="flex-row flex-wrap gap-2">
            <Button
              label={semester.isCurrent ? "This Is the Current Semester" : "Make Current"}
              variant="secondary"
              disabled={semester.isCurrent}
              status={statusOf(current)}
              errorLabel="Couldn't change it"
              onPress={() => current.mutate(undefined)}
            />
          </View>
        ) : null}
      </DetailsPart>
    </>
  );
}

/// Which of the courses run in this semester.
function useSemesterMembers(semesterId: string, courseIds: string[]) {
  const db = useDb();
  return useQuery({
    queryKey: ["local", "semester-members", semesterId, courseIds.join(",")],
    queryFn: async () => {
      const found: string[] = [];
      for (const id of courseIds) if ((await courseSemester(db, id)) === semesterId) found.push(id);
      return found;
    },
  });
}

/// The semester a course runs in, chosen from the Space's semesters, as a row of its card.
export function CourseSemesterPicker({
  courseId,
  spaceId,
  readOnly,
}: {
  courseId: string;
  spaceId: string;
  readOnly: boolean;
}) {
  const theme = useTheme();
  const { data: semesters = [] } = useSemesters(spaceId);
  const { data: current } = useCourseSemester(courseId);
  const set = useLocalWrite((db, semesterId: string | null) =>
    setCourseSemester(db, courseId, semesterId),
  );
  if (semesters.length === 0) return null;
  return (
    <ChoiceProperty
      icon={<IconCalendarWeek size={20} color={theme.colors.mutedForeground} />}
      label="Semester"
      value={current ?? "none"}
      readOnly={readOnly}
      options={[
        { id: "none", label: "None" },
        // Each with its icon, when it runs and whether it is the current one, as the
        // desktop's picker shows a semester.
        ...semesters.map((s) => ({
          id: s.entity.id,
          label: s.entity.title || "Untitled",
          glyph: IconCalendarWeek,
          tint: "blue",
          subtitle: semesterRange(s) ?? s.entity.key,
          detail: s.isCurrent ? "Current" : undefined,
        })),
      ]}
      onChange={(id) => set.mutate(id === "none" ? null : id)}
    />
  );
}

/// New Semester, as Linear's compose sheet (D65): the term system, term, year and the
/// region's typical dates as pills give its title and dates; the title can be changed.
export function NewSemesterScreen({ spaceId }: { spaceId?: string }) {
  const router = useRouter();
  const close = useCloseSheet();
  const { data: spaces = [] } = useSpaces();
  const [chosen, setChosen] = useState<string | null>(spaceId ?? null);
  const space = chosen ?? spaces[0]?.id ?? null;
  const [system, setSystem] = useState<AcademicSystemKey>("winter_summer");
  const guess = guessCurrentTerm(system);
  const [termKey, setTermKey] = useState<string | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [region, setRegion] = useState<string | null>(null);
  const [own, setOwn] = useState<{ start: string | null; end: string | null }>({
    start: null,
    end: null,
  });
  const custom = region === "custom";
  const [named, setNamed] = useState<string | null>(null);
  const def = ACADEMIC_SYSTEMS[system];
  const term = def.terms.find((t) => t.key === (termKey ?? guess.term.key)) ?? guess.term;
  const theYear = year ?? guess.year;
  const regions = REGION_TERM_DATES.filter((r) => r.system === system);
  const window = regions.find((r) => r.key === region)?.windows[term.key];
  const typical = window ? resolveTermDates(window, theYear) : null;
  const dates = custom ? { startDate: own.start, endDate: own.end } : typical;
  const title = named ?? def.formatTitle(term, theYear);
  const muted = useTheme().colors.mutedForeground;
  const create = useLocalWrite((db, _: undefined) => {
    if (!space) throw new Error("Make a Space first.");
    return createSemester(db, space, {
      title: title.trim(),
      termType: term.key,
      year: theYear,
      startDate: dates?.startDate ?? null,
      endDate: dates?.endDate ?? null,
    });
  });
  return (
    <View className="gap-1">
      <ComposeHeader
        sendLabel="Create Semester"
        canSend={space !== null && title.trim() !== "" && !create.isPending}
        onSend={() =>
          create.mutate(undefined, {
            onSuccess: (id) => close(() => router.push(`/entity/${id}`)),
          })
        }
        context={
          spaceId ? null : (
            <PillSelect
              label="Space"
              value={space}
              options={spaces.map(spaceOption)}
              onChange={setChosen}
            />
          )
        }
      />
      <ComposeTitle
        label="Semester title"
        value={title}
        onChangeText={setNamed}
        placeholder="Winter 2026/27"
        autoFocus={false}
      />
      {custom ? (
        <View className="flex-row flex-wrap gap-2">
          <DayPill
            label="Starts"
            value={own.start}
            onChange={(start) => setOwn((o) => ({ ...o, start }))}
          />
          <DayPill
            label="Ends"
            value={own.end}
            onChange={(end) => setOwn((o) => ({ ...o, end }))}
          />
        </View>
      ) : null}
      <Text tone="muted">
        {dates?.startDate && dates.endDate
          ? `${dayLabel(dates.startDate)} to ${dayLabel(dates.endDate)}`
          : custom
            ? "Pick the day it starts and the day it ends."
            : "No dates yet. Pick a timespan for them."}
      </Text>
      {create.error ? (
        <Text tone="destructive" variant="small">
          {create.error.message}
        </Text>
      ) : null}
      <ComposeFooter>
        <PillSelect
          label="Term system"
          icon={<IconSchool size={18} color={muted} />}
          value={system}
          options={ACADEMIC_SYSTEM_KEYS.map((key) => ({
            id: key,
            label: ACADEMIC_SYSTEMS[key].label,
          }))}
          onChange={(key) => {
            setSystem(key);
            setTermKey(null);
            setRegion(null);
          }}
        />
        <PillSelect
          label="Term"
          icon={<IconCalendarWeek size={18} color={muted} />}
          value={term.key}
          options={termOptions(def.terms)}
          onChange={setTermKey}
        />
        <YearPill label="Year" value={theYear} onChange={setYear} />
        <PillSelect
          label="Timespan"
          icon={<IconMapPin size={18} color={muted} />}
          value={region}
          options={[
            { id: "none", label: "No dates" },
            ...regions.map((r) => ({ id: r.key, label: r.label })),
            { id: "custom", label: "Custom" },
          ]}
          onChange={(key) => setRegion(key === "none" ? null : key)}
        />
      </ComposeFooter>
    </View>
  );
}

/// The semester at a glance, rolled up across its courses: sessions this week, exams in the
/// next 7 days and assignments still open.
function SemesterStats({ spaceId, courseIds }: { spaceId: string; courseIds: string[] }) {
  const { data: sessions = [] } = useSessions({ spaceId });
  const { data: exams = [] } = useExams({ spaceId });
  const { data: assignments = [] } = useAssignments({ spaceId });
  const today = localDay();
  const weekEnd = addDays(today, 6);
  const horizon = addDays(today, 7);
  const mine = new Set(courseIds);
  const week = sessions.filter(
    (s) =>
      s.courseId && mine.has(s.courseId) && !s.cancelled && s.date >= today && s.date <= weekEnd,
  ).length;
  const coming = exams.filter(
    (e) =>
      e.courseId &&
      mine.has(e.courseId) &&
      e.status !== "done" &&
      e.examDate &&
      e.examDate >= today &&
      e.examDate <= horizon,
  ).length;
  const open = assignments.filter(
    (a) =>
      a.courseId && mine.has(a.courseId) && a.status !== "submitted" && a.status !== "evaluated",
  ).length;
  const stat = (value: number, label: string) => (
    <View className="flex-1 items-center gap-0.5 rounded-lg border border-border p-3">
      <Text className="font-heading text-2xl">{value}</Text>
      <Text variant="small" tone="muted" className="text-center">
        {label}
      </Text>
    </View>
  );
  return (
    <View className="flex-row gap-2">
      {stat(week, "sessions this week")}
      {stat(coming, "upcoming exams")}
      {stat(open, "open assignments")}
    </View>
  );
}

/// Takes a course that has no semester yet into this one, or makes a new one and links it.
function AddCourse({
  semesterId,
  spaceId,
  unassigned,
}: {
  semesterId: string;
  spaceId: string;
  unassigned: { entity: { id: string; title: string } }[];
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const link = useLocalWrite((db, courseId: string) => setCourseSemester(db, courseId, semesterId));
  const create = useLocalWrite(async (db, title: string) => {
    const course = await createCourse(db, spaceId, title);
    await setCourseSemester(db, course, semesterId);
  });
  return (
    <View testID="add-course" style={{ alignItems: "stretch" }}>
      <Button
        label="Add Course"
        variant="secondary"
        icon={<IconPlus size={16} color={theme.colors.foreground} />}
        onPress={() => setOpen(true)}
      />
      <Sheet open={open} onOpenChange={setOpen} title="Add Course" presentation="card">
        <OptionList
          label="Courses without a semester"
          search
          options={unassigned.map((c) => ({
            id: c.entity.id,
            label: c.entity.title || "Untitled",
          }))}
          value={null}
          onChange={(id) => link.mutate(id)}
          onCreate={(title) => create.mutate(title, { onSuccess: () => setOpen(false) })}
        />
      </Sheet>
    </View>
  );
}

/// Which page is the next to write, drawn as the main button: the Jot first, then the Note.
export function primarySessionPage(hasJot: boolean, hasNote: boolean): "jot" | "note" | null {
  if (!hasJot) return "jot";
  return hasNote ? null : "note";
}

/// The Jot and the Note written for this session: each opens, or is made on the spot.
function SessionPages({ sessionId, readOnly }: { sessionId: string; readOnly: boolean }) {
  const { data: jot } = useSessionPage(sessionId, "jot");
  const { data: note } = useSessionPage(sessionId, "note");
  const primary = primarySessionPage(Boolean(jot), Boolean(note));
  return (
    <View className="gap-3">
      <SessionPageCard
        sessionId={sessionId}
        kind="jot"
        readOnly={readOnly}
        primary={primary === "jot"}
      />
      <SessionPageCard
        sessionId={sessionId}
        kind="note"
        readOnly={readOnly}
        primary={primary === "note"}
      />
    </View>
  );
}

function SessionPageCard({
  sessionId,
  kind,
  readOnly,
  primary,
}: {
  sessionId: string;
  kind: "jot" | "note";
  readOnly: boolean;
  primary: boolean;
}) {
  const router = useRouter();
  const theme = useTheme();
  const { data: page } = useSessionPage(sessionId, kind);
  const make = useLocalWrite((db, _: undefined) => createSessionPage(db, sessionId, kind));
  const noun = kind === "jot" ? "Jot" : "Note";
  if (page) {
    return (
      <Section title={noun}>
        <Row
          title={page.title || `Untitled ${noun}`}
          subtitle={page.key}
          icon={<EntityIcon type={kind} icon={page.icon} />}
          onPress={() => router.push(`/entity/${page.id}`)}
        />
      </Section>
    );
  }
  if (readOnly) return null;
  return (
    <View>
      <Button
        label={`Create ${noun} for This Session`}
        variant={primary ? "default" : "secondary"}
        icon={
          kind === "jot" ? (
            <IconFeather
              size={18}
              color={primary ? theme.colors.primaryForeground : theme.colors.foreground}
            />
          ) : (
            <IconNotes
              size={18}
              color={primary ? theme.colors.primaryForeground : theme.colors.foreground}
            />
          )
        }
        status={statusOf(make)}
        errorLabel="Couldn't create it"
        onPress={() => make.mutate(undefined, { onSuccess: (id) => router.push(`/entity/${id}`) })}
      />
    </View>
  );
}
