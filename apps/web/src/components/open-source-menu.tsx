"use client";

import { useState } from "react";
import { IconChevronDown } from "@/components/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@nookly/ui/components/popover";
import { cn } from "@nookly/ui/lib/utils";
import type { PackSlug } from "@/lib/open-source";
import { PackGlyph } from "./open-source/previews";

export interface OpenSourceMenuProps {
  label: string;
  title: string;
  packs: { slug: PackSlug; href: string; name: string; tagline: string }[];
  all: { href: string; label: string };
}

/// "Open source" in the bar: a small menu of what Nookly gives away, one row per package, and
/// a link to the page that lists them all. A new package adds a row by itself.
export function OpenSourceMenu({ label, title, packs, all }: OpenSourceMenuProps) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground"
        >
          {label}
          <IconChevronDown size={12} className={cn("transition-transform", open && "rotate-180")} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} aria-label={label} className="w-72 p-1.5">
        <p className="px-2.5 pt-1.5 pb-1 text-xs text-muted-foreground">{title}</p>
        <nav aria-label={label} className="flex flex-col">
          {packs.map((pack) => (
            <a
              key={pack.slug}
              href={pack.href}
              className="flex items-center gap-3 rounded-md px-2.5 py-2 transition-colors hover:bg-accent"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background">
                <PackGlyph slug={pack.slug} />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-sm font-medium">{pack.name}</span>
                <span className="truncate text-xs text-muted-foreground">{pack.tagline}</span>
              </span>
            </a>
          ))}
          <a
            href={all.href}
            className="mt-1 rounded-md border-t border-border px-2.5 pt-2.5 pb-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            {all.label}
          </a>
        </nav>
      </PopoverContent>
    </Popover>
  );
}
