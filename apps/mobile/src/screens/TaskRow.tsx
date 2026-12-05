import type { TaskRecord, TaskStatus } from "@nookly/shared/data";
import { IconArrowBackUp, IconCalendarEvent } from "../ui/generated/glass-icons.tsx";
import { RowDivider, useRowEdge } from "../ui/row-edge.tsx";
import { useEntityMenu } from "./entity-actions.tsx";
import { setTaskDates, setTaskStatus } from "@nookly/shared/data";
import { EntitySwipe } from "./EntitySwipe.tsx";
import { StatusIcon } from "./StatusIcon.tsx";
import { useRouter } from "expo-router";
import { useLocalWrite } from "../data/context.tsx";
import { Badge, SpaceDot } from "../ui/Badge.tsx";
import { ListItem } from "../ui/ListMotion.tsx";
import { Text } from "../ui/Text.tsx";
import { cn } from "../ui/classes.ts";
import { Pressable, View } from "react-native";
import { effortLabel } from "@nookly/shared/effort";
import { useSetting } from "../data/settings.ts";
import { dueText } from "./dashboard-model.ts";
import { haptic } from "../ui/haptics.ts";
import { OptionList } from "../ui/sheet/OptionList.tsx";
import { useOptionalSheetHost } from "../ui/sheet/SheetHost.tsx";
import { CHECK_PRESS_SCALE } from "../ui/motion.ts";
import Animated from "react-native-reanimated";
import { usePressScale } from "../ui/press.ts";
import { CONTROL_SIZE, touchSlop } from "../ui/touch.ts";
import { addDays, dayLabel, localDay } from "./dates.ts";

/// A start date kept on or before the new due date.
const startNoLaterThan = (start: string | null, due: string) =>
  start !== null && start.slice(0, 10) > due ? due : start;

/// A task's or an assignment's circle in a list, as the desktop's row: a tap opens its
/// statuses to pick from, the circle giving way under the finger.
export function StatusButton({
  title,
  status,
  statuses,
  onPick,
}: {
  title: string;
  status: TaskStatus | undefined;
  statuses: TaskStatus[];
  onPick: (statusId: string) => void;
}) {
  const host = useOptionalSheetHost();
  const press = usePressScale(CHECK_PRESS_SCALE);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Status of ${title}`}
      accessibilityValue={{ text: status?.name ?? "" }}
      hitSlop={touchSlop(CONTROL_SIZE.check)}
      unstable_pressDelay={0}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      onPress={() =>
        host?.present({
          title: "Status",
          content: (
            <OptionList
              label="Status"
              search={false}
              value={status?.id ?? null}
              options={statuses.map((s) => ({
                id: s.id,
                label: s.name,
                icon: <StatusIcon status={s} size={17} />,
                tint: s.color,
              }))}
              onChange={(id) => {
                if (statuses.find((s) => s.id === id)?.doneness === 100) haptic("complete");
                onPick(id);
              }}
            />
          ),
        })
      }
    >
      {/* The button says what it does; the status's own name would read twice. */}
      <Animated.View
        style={press.style}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <StatusIcon status={status} />
      </Animated.View>
    </Pressable>
  );
}

/// When a task is due, said once: how late it is or "Today" and "Tomorrow" while it is
/// close, the day itself once it is further out.
export function DueLine({
  day,
  due,
}: {
  day: string;
  due: { text: string; overdue: boolean } | null;
}) {
  const near = due && (due.overdue || due.text === "Today" || due.text === "Tomorrow");
  return (
    <Text
      variant="small"
      tone={due?.overdue ? "destructive" : due?.text === "Today" ? "caution" : "muted"}
    >
      {near ? due.text : dayLabel(day)}
    </Text>
  );
}

interface TaskParts {
  task: TaskRecord;
  statuses: TaskStatus[];
  spaceColor?: string;
  /// Shown with the Space's color where tasks of several Spaces are listed together.
  spaceName?: string;
  labels?: { id: string; name: string; color: string }[];
}

/// A task's second line: its key, when it is due, its labels, its Space and its effort.
function TaskMeta({
  task,
  due,
  labels,
  spaceName,
  spaceColor,
  className,
}: {
  task: TaskRecord;
  due: { text: string; overdue: boolean } | null;
  labels: { id: string; name: string }[];
  spaceName?: string;
  spaceColor?: string;
  className?: string;
}) {
  const [scale] = useSetting("general.effortScale");
  return (
    <View className={cn("flex-row flex-wrap items-center gap-x-2 gap-y-1", className)}>
      <Text variant="small" tone="muted">
        {task.entity.key}
      </Text>
      {task.dueDate ? <DueLine day={task.dueDate} due={due} /> : null}
      {labels.map((label) => (
        <Badge key={label.id} label={label.name} size="sm" />
      ))}
      {spaceName ? (
        <View className="flex-row items-center gap-1">
          {spaceColor ? <SpaceDot color={spaceColor} /> : null}
          <Text variant="small" tone="muted">
            {spaceName}
          </Text>
        </View>
      ) : spaceColor ? (
        <SpaceDot color={spaceColor} />
      ) : null}
      {task.effort !== null ? <Badge label={effortLabel(task.effort, scale)} size="sm" /> : null}
    </View>
  );
}

/// A task on a board's card, as the desktop's: its circle and title, the title on up to
/// three lines, then the rest under it.
export function TaskCard({ task, statuses, spaceColor, spaceName, labels = [] }: TaskParts) {
  const status = statuses.find((s) => s.id === task.statusId);
  const finished = (status?.doneness ?? 0) >= 100;
  const setStatus = useLocalWrite((db, statusId: string) =>
    setTaskStatus(db, task.entity.id, statusId),
  );
  const due = task.dueDate && !finished ? dueText(task.dueDate.slice(0, 10), localDay()) : null;
  return (
    <>
      <View className={cn("flex-row items-start gap-3", finished && "opacity-50")}>
        <StatusButton
          title={task.entity.title || "Untitled"}
          status={status}
          statuses={statuses}
          onPick={(id) => setStatus.mutate(id)}
        />
        <Text numberOfLines={3} className="flex-1">
          {task.entity.title || "Untitled"}
        </Text>
      </View>
      <TaskMeta
        task={task}
        due={due}
        labels={labels}
        spaceName={spaceName}
        spaceColor={spaceColor}
      />
    </>
  );
}

/// A task in a list. Swipe right to bring it to today (or tomorrow, once due), left for its
/// menu or the Trash.
/// Two lines, like the desktop's row: the status and title, then the key, when it is due and
/// how long that is, its labels, its Space and its effort.
export function TaskRow({ task, statuses, spaceColor, spaceName, labels = [] }: TaskParts) {
  const entityMenu = useEntityMenu();
  const router = useRouter();
  const status = statuses.find((s) => s.id === task.statusId);
  const finished = (status?.doneness ?? 0) >= 100;
  const setStatus = useLocalWrite((db, statusId: string) =>
    setTaskStatus(db, task.entity.id, statusId),
  );
  const today = localDay();
  // Due today or before: the swipe moves it on to tomorrow; otherwise it brings it to today.
  const soon = task.dueDate !== null && task.dueDate.slice(0, 10) <= today;
  const schedule = useLocalWrite((db, day: string) =>
    setTaskDates(db, task.entity.id, startNoLaterThan(task.startDate, day), day),
  );
  const due = task.dueDate && !finished ? dueText(task.dueDate.slice(0, 10), today) : null;
  const edge = useRowEdge({ inSwipeRow: true });
  return (
    <ListItem>
      <EntitySwipe
        entity={task.entity}
        own={[
          finished
            ? {
                label: "Reopen",
                icon: IconArrowBackUp,
                tone: "positive",
                onPress: () => setStatus.mutate("todo"),
              }
            : {
                label: soon ? "Tomorrow" : "Today",
                icon: IconCalendarEvent,
                tone: "accent",
                onPress: () => schedule.mutate(soon ? addDays(today, 1) : today),
              },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${task.entity.title || "Untitled"}, ${task.entity.key}`}
          onPress={() => router.push(`/entity/${task.entity.id}`)}
          onLongPress={() => entityMenu(task.entity)}
          style={edge}
          className={cn(
            "min-h-14 justify-center gap-1 py-2 active:bg-accent/40",
            finished && "opacity-50",
          )}
        >
          <View className="flex-row items-center gap-3">
            <StatusButton
              title={task.entity.title || "Untitled"}
              status={status}
              statuses={statuses}
              onPick={(id) => setStatus.mutate(id)}
            />
            <Text numberOfLines={1} className="flex-1">
              {task.entity.title || "Untitled"}
            </Text>
          </View>
          <TaskMeta
            task={task}
            due={due}
            labels={labels}
            spaceName={spaceName}
            spaceColor={spaceColor}
            className="pl-8"
          />
          <RowDivider />
        </Pressable>
      </EntitySwipe>
    </ListItem>
  );
}
