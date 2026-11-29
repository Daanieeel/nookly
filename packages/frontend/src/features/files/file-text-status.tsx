import type { FileTextIconName, FileTextTone } from "@nookly/shared/file-text";
import { fileTextStatus } from "@nookly/shared/file-text";
import {
  IconAlertTriangle,
  IconClock,
  IconDeviceDesktop,
  IconDeviceDesktopExclamation,
  IconLoader2,
  IconLock,
  IconRefresh,
} from "#/components/icons.tsx";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { StatusButtonContent, useActionStatus } from "#/components/action-feedback.tsx";
import { PropertyRow } from "#/components/property-row.tsx";
import { Button } from "@nookly/ui/components/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@nookly/ui/components/tooltip";
import { cn } from "@nookly/ui/lib/utils";
import { retryFileText } from "#/lib/api/files.ts";
import type { FileEntity } from "#/lib/api/types.ts";
import { qk } from "#/lib/query-keys.ts";

const ICONS = {
  clock: IconClock,
  reading: IconLoader2,
  computer: IconDeviceDesktop,
  computerOff: IconDeviceDesktopExclamation,
  lock: IconLock,
  alert: IconAlertTriangle,
} satisfies Record<FileTextIconName, typeof IconClock>;

const TONES = {
  muted: "text-muted-foreground",
  caution: "text-caution",
  warning: "text-warning",
} satisfies Record<FileTextTone, string>;

function StateIcon({ icon, tone }: { icon: FileTextIconName; tone: FileTextTone }) {
  const Icon = ICONS[icon];
  return (
    <Icon
      size={14}
      aria-hidden
      className={cn("shrink-0", TONES[tone], icon === "reading" && "animate-spin")}
    />
  );
}

/// The mark beside a File whose text is not there yet. Nothing for one that is done. It
/// opens the File like the row it sits in, which is how the keyboard gets there.
export function FileTextMark({ file, onOpen }: { file: FileEntity; onOpen: () => void }) {
  if (!file.textState) return null;
  const { label, icon, tone } = fileTextStatus(file.textState);
  if (!icon) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          tabIndex={-1}
          aria-label={label}
          onClick={onOpen}
          className="pointer-events-auto relative flex shrink-0 cursor-pointer items-center"
        >
          <StateIcon icon={icon} tone={tone} />
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/// The File page's "Search" property, with a way to try again after a failure.
export function FileTextRow({ file }: { file: FileEntity }) {
  const queryClient = useQueryClient();
  const { entity, textState } = file;
  const retry = useMutation({
    mutationFn: () => retryFileText(entity.id),
    onSuccess: (asked) => {
      queryClient.setQueryData(qk.files.byId(entity.id), asked);
      return queryClient.invalidateQueries({ queryKey: qk.files.bySpace(entity.spaceId) });
    },
  });
  const retryStatus = useActionStatus(retry, { revertErrors: true });
  if (!textState) return null;
  const { label, icon, tone } = fileTextStatus(textState);
  return (
    <PropertyRow label="Search" alignTop>
      <div className="flex min-h-7 items-start gap-2 px-2 py-1 text-sm">
        {icon && (
          <span className="flex h-5 items-center">
            <StateIcon icon={icon} tone={tone} />
          </span>
        )}
        <span className="min-w-0">{label}</span>
      </div>
      {(textState === "failed" || retryStatus !== "idle") && (
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5"
          onClick={() => !retry.isPending && retry.mutate()}
        >
          <StatusButtonContent
            status={retryStatus}
            icon={<IconRefresh />}
            label="Try Again"
            successLabel="Waiting"
            errorLabel="Couldn't ask, try again"
          />
        </Button>
      )}
    </PropertyRow>
  );
}
