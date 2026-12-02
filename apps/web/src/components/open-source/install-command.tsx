"use client";

import { CopyButton } from "@nookly/ui/components/copy-button";

/// The command that installs a package, with a button that copies it.
export function InstallCommand({ command, copyLabel }: { command: string; copyLabel: string }) {
  return (
    <div className="flex items-center gap-1 rounded-lg border border-border bg-muted py-1 pr-1 pl-3">
      <code className="font-mono text-sm">{command}</code>
      <CopyButton
        value={command}
        aria-label={copyLabel}
        iconClassName="size-4"
        className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
      />
    </div>
  );
}
