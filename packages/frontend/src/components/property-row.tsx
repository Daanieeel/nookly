import type { ReactNode } from "react";
import { cn } from "@nookly/ui/lib/utils";
import { PROPERTY_VALUE } from "#/classes.ts";

/// A property's value in a detail sidebar: a full width, quiet button that opens
/// its picker.
export { PROPERTY_VALUE };

/// One labelled row of Linear's properties panel. `alignTop` is for a value that can
/// take more than one line: the label then stays beside the first.
export function PropertyRow({
  label,
  alignTop = false,
  children,
}: {
  label: string;
  alignTop?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn("grid grid-cols-[6rem_1fr] gap-1", alignTop ? "items-start" : "items-center")}
    >
      <span className={cn("truncate px-2 text-xs text-muted-foreground", alignTop && "py-1.5")}>
        {label}
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
