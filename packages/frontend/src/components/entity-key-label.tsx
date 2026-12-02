import { cn } from "@nookly/ui/lib/utils";

/// An entity's `TSK-14` key as quiet monospace text, for list rows and pickers. Apart from
/// `entity-key.tsx` so the website can draw it without the app's clipboard.
export function EntityKey({ entityKey, className }: { entityKey: string; className?: string }) {
  return (
    <span
      className={cn(
        "shrink-0 font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums",
        className,
      )}
    >
      {entityKey}
    </span>
  );
}
