import type { CSSProperties } from "react";
import { type ActionStatus, StatusButtonContent } from "#/components/action-feedback.tsx";
import { IconCheck, IconChevronLeft } from "#/components/icons.tsx";
import { ModuleDrawing } from "#/components/module-art.tsx";
import {
  MODULE_COLORS,
  MODULE_DESCRIPTIONS,
  MODULE_FEATURES,
  MODULE_ICONS,
  MODULE_LABELS,
  MODULE_PASSENGERS,
} from "#/lib/modules.ts";
import type { ModuleKey } from "#/lib/store/nav.ts";
import { Button } from "@nookly/ui/components/button";
import { cn } from "@nookly/ui/lib/utils";

/// What a card or the page of a module knows about the Space it would go to and how adding it
/// is going: the one module being added shows its status, the others stay as they are.
export interface ModuleOffer {
  moduleKey: ModuleKey;
  spaceName: string;
  added: boolean;
  /// The Space's modules are still being read, so nothing can be told to be added or not yet.
  loading: boolean;
  status: ActionStatus;
  onAdd: () => void;
}

/// A module's glass icon on a tile, in its own color.
function ModuleIcon({ moduleKey, large = false }: { moduleKey: ModuleKey; large?: boolean }) {
  const Icon = MODULE_ICONS[moduleKey];
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center border bg-background shadow-xs",
        large ? "size-12 rounded-2xl" : "size-9 rounded-xl",
      )}
    >
      <Icon size={large ? 28 : 20} color={MODULE_COLORS[moduleKey]} />
    </span>
  );
}

/// A module's picture: what it looks like in use, on a wash of its color.
function ModuleArt({ moduleKey, large = false }: { moduleKey: ModuleKey; large?: boolean }) {
  return (
    <div
      aria-hidden
      className={cn(
        "module-art shrink-0 overflow-hidden",
        large ? "h-56 rounded-xl border" : "h-28 border-b",
      )}
    >
      <div className="size-full transition-transform duration-300 group-hover/card:scale-105 motion-reduce:transition-none">
        <ModuleDrawing moduleKey={moduleKey} />
      </div>
    </div>
  );
}

/// The button that adds a module, or says it is there: one box that swaps its content for
/// pending, error and the "Added" state.
function AddButton({
  offer,
  className,
  size,
  variant = "secondary",
}: {
  offer: ModuleOffer;
  className?: string;
  size?: "sm";
  variant?: "secondary" | "default";
}) {
  const label = MODULE_LABELS[offer.moduleKey];
  if (offer.added) {
    return (
      <span
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-muted-foreground",
          className,
        )}
      >
        <IconCheck className="size-4 text-positive" />
        Added
      </span>
    );
  }
  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      aria-label={`Add ${label} to ${offer.spaceName}`}
      disabled={offer.status === "pending" || offer.loading}
      onClick={offer.onAdd}
    >
      <StatusButtonContent status={offer.status} label="Add" errorLabel="Couldn't add, try again" />
    </Button>
  );
}

/// One module of the gallery. Opening it shows its page; the Add button adds it on the spot.
export function ModuleCard({ offer, onOpen }: { offer: ModuleOffer; onOpen: () => void }) {
  const { moduleKey } = offer;
  return (
    <article
      data-glass-group=""
      // The card, and everything in it, takes the module's own color.
      // SAFETY: `--module-color` only ever receives a hex color of `MODULE_COLORS` —
      // `CSSProperties` just doesn't model custom properties.
      style={{ "--module-color": MODULE_COLORS[moduleKey] } as CSSProperties}
      className={cn(
        "group/card relative flex flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xs transition-shadow duration-200 hover:border-foreground/20 hover:shadow-md has-[[data-card-open]:focus-visible]:ring-2 has-[[data-card-open]:focus-visible]:ring-ring/50",
        offer.added && "bg-muted/30",
      )}
    >
      <ModuleArt moduleKey={moduleKey} />
      <div className="flex flex-1 items-start gap-3 p-3 pb-2">
        <ModuleIcon moduleKey={moduleKey} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 className="text-sm font-semibold">
            <button
              type="button"
              data-card-open=""
              onClick={onOpen}
              // The whole card opens its page: the button's box is stretched over it, under the
              // Add button.
              className="cursor-pointer outline-hidden after:absolute after:inset-0"
            >
              {MODULE_LABELS[moduleKey]}
            </button>
          </h3>
          <p className="line-clamp-2 text-xs text-muted-foreground">
            {MODULE_DESCRIPTIONS[moduleKey]}
          </p>
        </div>
      </div>
      <div className="relative flex justify-end px-3 pb-3">
        <AddButton offer={offer} size="sm" />
      </div>
    </article>
  );
}

/// The page of a module: a big picture, what it is, what it gives you, and the Add button.
export function ModuleDetail({ offer, onBack }: { offer: ModuleOffer; onBack: () => void }) {
  const { moduleKey } = offer;
  const passengers = MODULE_PASSENGERS.get(moduleKey) ?? [];
  return (
    <section
      aria-label={MODULE_LABELS[moduleKey]}
      // The card, and everything in it, takes the module's own color.
      // SAFETY: `--module-color` only ever receives a hex color of `MODULE_COLORS` —
      // `CSSProperties` just doesn't model custom properties.
      style={{ "--module-color": MODULE_COLORS[moduleKey] } as CSSProperties}
      className="flex flex-col gap-5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-right-2 motion-safe:duration-200"
    >
      <Button variant="ghost" size="sm" className="-ml-2 self-start" onClick={onBack}>
        <IconChevronLeft />
        All modules
      </Button>
      <ModuleArt moduleKey={moduleKey} large />
      <div className="flex items-start gap-4">
        <ModuleIcon moduleKey={moduleKey} large />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="text-2xl font-semibold tracking-tight">{MODULE_LABELS[moduleKey]}</h2>
          <p className="text-sm text-muted-foreground">{MODULE_DESCRIPTIONS[moduleKey]}</p>
        </div>
        <AddButton offer={offer} variant="default" className="shrink-0" />
      </div>
      <div className="flex flex-col gap-3 border-t pt-5">
        <h3 className="text-xs font-medium text-muted-foreground">What you get</h3>
        <ul className="flex flex-col gap-2.5">
          {MODULE_FEATURES[moduleKey].map((line) => (
            <li key={line} className="flex items-start gap-2.5 text-sm">
              <span className="module-tint mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-sm">
                <IconCheck className="size-2.5" />
              </span>
              {line}
            </li>
          ))}
        </ul>
        {passengers.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Comes with {passengers.map((key) => MODULE_LABELS[key]).join(" and ")}.
          </p>
        )}
      </div>
    </section>
  );
}
