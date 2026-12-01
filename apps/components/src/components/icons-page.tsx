"use client";

import { GlassIconProvider } from "@d_danieeel/glass-icons";
import Link from "next/link";
import { memo, useState } from "react";
import { Button } from "@nookly/ui/components/button";
import { TooltipProvider } from "@nookly/ui/components/tooltip";
import { ICON_FAMILIES, type IconEntry } from "@/gallery/icon-families";
import { FilterInput, ThemeToggle, useTheme } from "./header-controls";

/// Large, as in the sidebar, and the small sizes most of the app uses.
const SIZES = [48, 20, 16, 14];

const TOTAL = ICON_FAMILIES.reduce((count, family) => count + family.icons.length, 0);

const plain = (text: string) => text.toLowerCase().replaceAll(/[\s-]/g, "");

/// By the exported name, or by the drawing's own (`star-outline` for `StarIcon`).
function matches({ name, Icon }: IconEntry, query: string): boolean {
  const drawing = Icon.displayName?.replace(/^GlassIcon\((.*)\)$/, "$1") ?? "";
  return [name, drawing].some((text) => plain(text).includes(plain(query)));
}

const Tile = memo(function Tile({ name, Icon }: IconEntry) {
  return (
    <figure
      data-glass-group=""
      className="flex flex-col items-center gap-3 rounded-xl border bg-card p-4 shadow-card"
    >
      <div className="flex h-12 items-center gap-3">
        {SIZES.map((size) => (
          <Icon key={size} size={size} className="shrink-0" />
        ))}
      </div>
      <figcaption className="text-center text-xs break-all text-muted-foreground">
        {name}
      </figcaption>
    </figure>
  );
});

/// Every icon Nookly draws, grey as the app shows it.
export function IconsPage() {
  const [query, setQuery] = useState("");
  const theme = useTheme();
  const families = ICON_FAMILIES.map((family) => ({
    ...family,
    icons: family.icons.filter((icon) => matches(icon, query)),
  })).filter((family) => family.icons.length > 0);
  const shown = families.reduce((count, family) => count + family.icons.length, 0);

  return (
    <TooltipProvider>
      <main className="min-h-svh">
        <header className="sticky top-0 z-10 flex items-center gap-2 border-b bg-background/80 px-4 py-3 backdrop-blur md:px-8">
          <h1 className="hidden pr-2 text-sm font-semibold md:block">Nookly icons</h1>
          <FilterInput label="Filter icons" value={query} onChange={setQuery} />
          <span className="ml-auto text-xs text-muted-foreground">
            {shown} of {TOTAL}
          </span>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/">Components</Link>
          </Button>
          <ThemeToggle />
        </header>
        <GlassIconProvider theme={theme}>
          <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-8 md:px-8">
            <p className="text-sm text-muted-foreground">
              Each icon at {SIZES.join(", ")} pixels, the same picture at every size.
            </p>
            {shown === 0 && (
              <p className="text-sm text-muted-foreground">Nothing matches “{query}”.</p>
            )}
            {families.map((family) => (
              <section key={family.name} aria-label={family.name} className="flex flex-col gap-3">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <h2 className="text-lg font-semibold">{family.name}</h2>
                  <code className="text-xs text-muted-foreground">{family.source}</code>
                </div>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-3">
                  {family.icons.map((icon) => (
                    <Tile key={icon.name} {...icon} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </GlassIconProvider>
      </main>
    </TooltipProvider>
  );
}
