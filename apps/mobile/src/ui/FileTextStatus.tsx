import { requestRead } from "@nookly/shared/data";
import {
  type FileTextIconName,
  type FileTextStatus,
  type FileTextTone,
  fileTextStatus,
} from "@nookly/shared/file-text";
import {
  IconAlertTriangle,
  IconClock,
  IconDeviceDesktop,
  IconDeviceDesktopExclamation,
  IconLoader2,
  IconLock,
  IconLockOpen,
  IconRefresh,
  IconSearch,
} from "./generated/glass-icons.tsx";
import { useState } from "react";
import { View } from "react-native";
import { useLocalWrite, useSyncState, useTextReader } from "../data/context.tsx";
import { useFileTextState } from "../data/queries.ts";
import { Button } from "./Button.tsx";
import { PasswordSheet } from "./PasswordSheet.tsx";
import { Spinning } from "./Spinning.tsx";
import { Text } from "./Text.tsx";
import { type Theme, useTheme } from "./theme.ts";

const ICONS = {
  clock: IconClock,
  reading: IconLoader2,
  computer: IconDeviceDesktop,
  computerOff: IconDeviceDesktopExclamation,
  lock: IconLock,
  alert: IconAlertTriangle,
} satisfies Record<FileTextIconName, typeof IconClock>;

const tint = (tone: FileTextTone, theme: Theme) =>
  tone === "muted" ? theme.colors.mutedForeground : theme.colors[tone];

/// How a file's text stands on this phone, or null for a file with nothing to read.
export function useFileTextStatus(id: string): FileTextStatus | null {
  const { data: state } = useFileTextState(id);
  const syncOn = useSyncState((s) => s.status.state !== "off");
  return state ? fileTextStatus(state, syncOn) : null;
}

function StateIcon({ status, size }: { status: FileTextStatus; size: number }) {
  const theme = useTheme();
  const Icon = status.icon ? ICONS[status.icon] : IconSearch;
  const drawn = <Icon size={size} color={tint(status.tone, theme)} strokeWidth={1.75} />;
  return status.icon === "reading" ? <Spinning>{drawn}</Spinning> : drawn;
}

/// The mark beside a file whose text is not there yet; nothing for one that is done. The
/// row it sits in says the same words to a screen reader.
export function FileTextMark({ status, size = 14 }: { status: FileTextStatus; size?: number }) {
  if (!status.icon) return null;
  return (
    <View testID={`file-text-${status.icon}`}>
      <StateIcon status={status} size={size} />
    </View>
  );
}

/// A file's page: where its text is, what a computer is needed for, another try after a
/// failure, and the password of a locked file.
export function FileTextSection({ id }: { id: string }) {
  const { data: state } = useFileTextState(id);
  const status = useFileTextStatus(id);
  const reader = useTextReader();
  const retry = useLocalWrite((db, file: string) => requestRead(db, reader.canRead, file));
  const theme = useTheme();
  const [asking, setAsking] = useState(false);
  if (!status) return null;
  return (
    <View className="gap-3">
      <View className="flex-row items-start gap-2">
        <View className="pt-0.5">
          <StateIcon status={status} size={18} />
        </View>
        <Text tone="muted" className="flex-1">
          {status.label}
        </Text>
      </View>
      {state === "failed" ? (
        <Button
          label="Try Again"
          variant="secondary"
          icon={<IconRefresh size={18} color={theme.colors.foreground} />}
          onPress={() => retry.mutate(id)}
        />
      ) : null}
      {state === "locked" ? (
        <Button
          label="Enter Password"
          variant="secondary"
          icon={<IconLockOpen size={18} color={theme.colors.foreground} />}
          onPress={() => setAsking(true)}
        />
      ) : null}
      <PasswordSheet
        open={asking}
        onOpenChange={setAsking}
        onSubmit={(password) => reader.unlock(id, password)}
      />
    </View>
  );
}
