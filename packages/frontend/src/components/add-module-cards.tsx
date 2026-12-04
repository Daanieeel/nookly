import { type ActionStatus, StatusButtonContent } from "#/components/action-feedback.tsx";
import { IconCheck, IconChevronLeft } from "#/components/icons.tsx";
import {
  MODULE_DESCRIPTIONS,
  MODULE_FEATURES,
  MODULE_ICONS,
  MODULE_LABELS,
  MODULE_PASSENGERS,
} from "#/lib/modules.ts";
import type { ModuleKey } from "#/lib/store/nav.ts";
import { Button } from "@nookly/ui/components/button";
import { cn } from "@nookly/ui/lib/utils";

/// What a card or the detail page of a module knows about the Space it would go to and how
/// adding it is going: the one module being added shows its status, the others stay as they are.
export interface ModuleOffer {
  moduleKey: ModuleKey;
  /// The Space's accent color.
  color: string;
  spaceName: string;
  added: boolean;
  status: ActionStatus;
  onAdd: () => void;
}

/// Where the light sits in a module's picture (one of the six places `styles.css` has), from
/// its key, so the cards of a gallery are not one picture over and over. The same module always
/// gets the same place.
function lightOf(moduleKey: ModuleKey): number {
  let sum = 0;
  for (const letter of moduleKey) sum += letter.codePointAt(0) ?? 0;
  return sum % 6;
}

/// A module's picture: its glass icon on a tile, lit in the color of the Space.
function ModuleArt({
  moduleKey,
  color,
  large = false,
}: {
  moduleKey: ModuleKey;
  color: string;
  large?: boolean;
}) {
  const Icon = MODULE_ICONS[moduleKey];
  return (
    <div
      aria-hidden
      data-light={lightOf(moduleKey)}
      className={cn(
        "module-art relative flex shrink-0 items-center justify-center overflow-hidden",
        large ? "h-52 rounded-xl border" : "h-28 border-b",
      )}
    >
      <span
        className={cn(
          "module-art-ring absolute rounded-full border",
          large ? "size-72" : "size-40",
        )}
      />
      <span
        className={cn(
          "module-art-ring-far absolute rounded-full border",
          large ? "size-112" : "size-64",
        )}
      />
      <span
        className={cn(
          "relative flex items-center justify-center border bg-background/80 shadow-lg backdrop-blur transition-transform duration-300 group-hover/card:scale-105 motion-reduce:transition-none",
          large ? "size-28 rounded-4xl" : "size-16 rounded-2xl",
        )}
      >
        <Icon size={large ? 60 : 36} color={color} />
      </span>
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
      disabled={offer.status === "pending"}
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
      className={cn(
        "group/card relative flex flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xs transition-shadow duration-200 hover:border-foreground/20 hover:shadow-md has-[[data-card-open]:focus-visible]:ring-2 has-[[data-card-open]:focus-visible]:ring-ring/50",
        offer.added && "bg-muted/30",
      )}
    >
      <ModuleArt moduleKey={moduleKey} color={offer.color} />
      <div className="flex flex-1 flex-col gap-1 p-3 pb-2">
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
      className="flex flex-col gap-5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-right-2 motion-safe:duration-200"
    >
      <Button variant="ghost" size="sm" className="-ml-2 self-start" onClick={onBack}>
        <IconChevronLeft />
        All modules
      </Button>
      <ModuleArt moduleKey={moduleKey} color={offer.color} large />
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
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
              <span className="module-tint mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full">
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
