import { useEffect, useRef, useState } from "react";
import { type SyncAccountState, heldLine } from "@nookly/shared/sync";
import {
  CloudCheckIcon,
  CloudIcon,
  CloudOffIcon,
  CloudStormIcon,
  CloudUpIcon,
  CloudXIcon,
  type GlassIcon,
  WarningIcon,
} from "@d_danieeel/glass-icons";
import { IconLoader2 } from "#/components/icons.tsx";
import { Button } from "@nookly/ui/components/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@nookly/ui/components/tooltip";
import { formatEditedAt } from "#/lib/relative-time.ts";
import { useNavStore } from "#/lib/store/nav.ts";
import { useAccountDialog } from "./account-dialog-store.ts";
import { useSyncState } from "./sync-instance.ts";

type Summary = {
  label: string;
  icon: GlassIcon;
  tone: string;
  /// A spinner turns inside the cloud while it works.
  loading?: boolean;
  /// What a click opens.
  opens: "account" | "settings" | "firstSync" | "conflicts";
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/// The sync state in a few words, for the titlebar: synced, syncing, offline,
/// stopped, or changes that need a look.
export function syncSummary(
  state: Pick<SyncAccountState, "user" | "status" | "migration" | "files">,
): Summary {
  const { user, status, migration, files } = state;
  if (!user) {
    return {
      label: "Not syncing. Sign in to sync.",
      icon: CloudOffIcon,
      tone: "text-muted-foreground",
      opens: "account",
    };
  }
  if (migration && migration.phase !== "done") {
    if (migration.phase === "failed") {
      return {
        label: "The first sync stopped before sending anything",
        icon: WarningIcon,
        tone: "text-destructive",
        opens: "firstSync",
      };
    }
    const total = migration.items + migration.files;
    const sent = migration.itemsSent + migration.filesSent;
    const share = total === 0 ? 0 : Math.floor((sent / total) * 100);
    return {
      label: `Bringing this device into your account, ${share}%`,
      icon: CloudUpIcon,
      tone: "text-muted-foreground",
      opens: "firstSync",
    };
  }
  if (status.conflicts > 0) {
    return {
      label: `${plural(status.conflicts, "change needs", "changes need")} a look`,
      icon: WarningIcon,
      tone: "text-caution",
      opens: "conflicts",
    };
  }
  switch (status.state) {
    case "syncing":
      return {
        label: "Syncing",
        icon: CloudIcon,
        tone: "text-muted-foreground",
        loading: true,
        opens: "settings",
      };
    case "offline":
      return {
        label:
          status.pending > 0
            ? `Offline. ${plural(status.pending, "change waits", "changes wait")} to sync.`
            : "Offline. Changes sync when you're back.",
        icon: CloudStormIcon,
        tone: "text-caution",
        opens: "settings",
      };
    case "error":
      return {
        label: `Sync stopped: ${status.error ?? "unknown error"}`,
        icon: CloudXIcon,
        tone: "text-destructive",
        opens: "settings",
      };
    default:
      break;
  }
  if (status.held > 0) {
    return {
      label: heldLine(status.held, "this computer"),
      icon: CloudUpIcon,
      tone: "text-caution",
      opens: "settings",
    };
  }
  const sending = files ? files.toUpload + files.toDownload : 0;
  if (sending > 0) {
    return {
      label: `Syncing ${plural(sending, "file", "files")}`,
      icon: CloudUpIcon,
      tone: "text-muted-foreground",
      opens: "settings",
    };
  }
  if (!status.live) {
    return {
      label: "Synced, but not live. Changes from your other devices may take a minute.",
      icon: CloudIcon,
      tone: "text-caution",
      opens: "settings",
    };
  }
  return {
    label: "Synced",
    icon: CloudCheckIcon,
    tone: "text-muted-foreground",
    opens: "settings",
  };
}

/// How long the icon stays green after a sync that moved changes.
const JUST_SYNCED_MS = 2000;

/// True for a moment after `changedAt` moves on: a sync that sent or brought changes, not a
/// check that found nothing, and not what was already synced when the button appeared.
function useJustSynced(changedAt: number | null): boolean {
  const [shown, setShown] = useState(false);
  const seen = useRef(changedAt);
  useEffect(() => {
    if (changedAt === null || changedAt === seen.current) return;
    seen.current = changedAt;
    setShown(true);
    const timer = setTimeout(() => setShown(false), JUST_SYNCED_MS);
    return () => clearTimeout(timer);
  }, [changedAt]);
  return shown;
}

/// A quiet sync indicator in the titlebar. Its tooltip says when it last synced. It turns
/// green for two seconds after a sync that moved changes (a colour change, no motion).
export function SyncStatusButton() {
  const user = useSyncState((s) => s.user);
  const status = useSyncState((s) => s.status);
  const migration = useSyncState((s) => s.migration);
  const files = useSyncState((s) => s.files);
  const summary = syncSummary({ user, status, migration, files });
  const Icon = summary.icon;
  const justSynced = useJustSynced(status.lastChangedAt) && summary.label === "Synced";
  const tone = justSynced ? "text-positive" : summary.tone;
  // Grey like its neighbours while there is nothing to see, else drawn in the state's colour.
  const color = tone === "text-muted-foreground" ? undefined : "currentColor";
  const open = () => {
    if (summary.opens === "account") useAccountDialog.getState().show("signIn");
    else if (summary.opens === "firstSync") useAccountDialog.getState().setFirstSyncOpen(true);
    else if (summary.opens === "conflicts") useAccountDialog.getState().setMergeOpen(true);
    else useNavStore.getState().openSettingsAt("account");
  };
  const when =
    user && status.lastSyncedAt && status.state === "idle"
      ? `Last synced ${formatEditedAt(new Date(status.lastSyncedAt).toISOString()).toLowerCase()}`
      : null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="iconSm"
          className="[&_svg[data-glass-icon]:not([data-text-icon])]:size-4.5"
          aria-label={summary.label}
          onClick={open}
        >
          <span className="relative flex [&_.animate-spin]:size-2">
            <Icon color={color} className={tone} />
            {summary.loading && (
              <IconLoader2 className="absolute top-[7.25px] left-[5px] animate-spin text-background motion-reduce:animate-none" />
            )}
          </span>
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {summary.label}
        {when && <span className="block text-muted-foreground">{when}</span>}
      </TooltipContent>
    </Tooltip>
  );
}
