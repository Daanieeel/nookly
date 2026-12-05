import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { statusOf, useCloseAfterSuccess } from "#/components/action-feedback.tsx";
import { ModuleCard, ModuleDetail, type ModuleOffer } from "#/components/add-module-cards.tsx";
import { IconSearch } from "#/components/icons.tsx";
import { SelectField } from "#/components/select-field.tsx";
import { SpaceIcon } from "#/components/sidebar/space-icon.tsx";
import { useSpaceModules } from "#/components/sidebar/use-space-modules.ts";
import { listSpaces } from "#/lib/api/spaces.ts";
import type { Space } from "#/lib/api/types.ts";
import {
  MODULE_DESCRIPTIONS,
  MODULE_FEATURES,
  MODULE_KEYS,
  MODULE_LABELS,
  MODULE_PASSENGERS,
  MODULE_SECTIONS,
  sectionModules,
} from "#/lib/modules.ts";
import { qk } from "#/lib/query-keys.ts";
import type { ModuleKey } from "#/lib/store/nav.ts";
import { foldText } from "#/lib/text-search.ts";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@nookly/ui/components/dialog";
import { Input } from "@nookly/ui/components/input";
import { cn } from "@nookly/ui/lib/utils";

/// The modules the gallery offers: all of them but the ones that only come along with another.
const PASSENGER_KEYS = new Set([...MODULE_PASSENGERS.values()].flat());
const OFFERED: ModuleKey[] = MODULE_KEYS.filter((key) => !PASSENGER_KEYS.has(key));

const ALL = "all";
type Category = typeof ALL | (typeof MODULE_SECTIONS)[number]["key"];
const CATEGORIES: { key: Category; label: string }[] = [
  { key: ALL, label: "All modules" },
  ...MODULE_SECTIONS,
];

/// Whether a module answers a search: by its name, what it is or what it gives you.
function matches(key: ModuleKey, search: string): boolean {
  const query = foldText(search.trim());
  if (query === "") return true;
  const text = [MODULE_LABELS[key], MODULE_DESCRIPTIONS[key], ...MODULE_FEATURES[key]];
  return text.some((line) => foldText(line).includes(query));
}

/// The gallery of modules a Space could have, in the way of an app store: categories on the
/// left, a grid of cards, and a page for each module. A module the Space has already shows as
/// added. Adding stays in the dialog while it runs, so the button shows pending and errors, and
/// the dialog closes once it went through.
export function AddModuleDialog({
  space,
  open,
  onOpenChange,
}: {
  space: Space;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && <AddModuleContent space={space} close={() => onOpenChange(false)} />}
    </Dialog>
  );
}

function AddModuleContent({ space: opener, close }: { space: Space; close: () => void }) {
  // Opens on the Space shown, and can be pointed at any other.
  const [targetId, setTargetId] = useState(opener.id);
  const { data: spaces = [] } = useQuery({ queryKey: qk.spaces, queryFn: listSpaces });
  const space = spaces.find((s) => s.id === targetId) ?? opener;
  const { usedKeys, addModule, loading } = useSpaceModules(space);
  useCloseAfterSuccess(addModule, close);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<Category>(ALL);
  const [opened, setOpened] = useState<ModuleKey | null>(null);

  const offerOf = (moduleKey: ModuleKey): ModuleOffer => ({
    moduleKey,
    spaceName: space.name,
    loading,
    added: usedKeys.includes(moduleKey),
    status: addModule.variables === moduleKey ? statusOf(addModule) : "idle",
    onAdd: () => {
      if (!addModule.isPending) addModule.mutate(moduleKey);
    },
  });

  const searching = search.trim() !== "";
  const shown = sectionModules(OFFERED.filter((key) => matches(key, search))).filter(
    (section) => searching || category === ALL || section.key === category,
  );
  const countOf = (key: Category) =>
    key === ALL ? OFFERED.length : sectionModules(OFFERED).find((s) => s.key === key)?.keys.length;

  return (
    <DialogContent
      className="h-[min(42rem,calc(100dvh-4rem))] max-w-5xl gap-0 overflow-hidden p-0"
      // Escape steps back from a module's page to the gallery before it closes the dialog.
      onEscapeKeyDown={(event) => {
        if (opened) {
          event.preventDefault();
          setOpened(null);
        }
      }}
    >
      <div className="flex min-h-0 flex-col md:flex-row">
        <aside className="flex shrink-0 flex-col gap-4 border-b bg-muted/40 p-4 md:w-56 md:border-r md:border-b-0 md:p-5">
          <div className="flex flex-col gap-1">
            <DialogTitle>Add a module</DialogTitle>
            <DialogDescription className="sr-only">
              Pick a module to add to {space.name}.
            </DialogDescription>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Add to</span>
            <SelectField
              aria-label="Space to add to"
              value={space.id}
              onChange={(id) => {
                setTargetId(id);
                setOpened(null);
              }}
              searchable={spaces.length > 6}
              searchPlaceholder="Search Spaces…"
              options={(spaces.length > 0 ? spaces : [opener]).map((s) => ({
                value: s.id,
                label: s.name,
                icon: <SpaceIcon space={s} size={14} />,
              }))}
            />
          </div>
          <nav
            aria-label="Categories"
            className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible"
          >
            {CATEGORIES.map((item) => {
              const selected = !searching && category === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-current={selected ? "true" : undefined}
                  onClick={() => {
                    setSearch("");
                    setOpened(null);
                    setCategory(item.key);
                  }}
                  className={cn(
                    "flex h-8 shrink-0 cursor-pointer items-center justify-between gap-3 rounded-md px-2.5 text-sm outline-hidden transition-colors hover:bg-accent focus-ring",
                    selected && "bg-accent font-medium",
                  )}
                >
                  {item.label}
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {countOf(item.key)}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="relative shrink-0 border-b px-4 py-3 pr-14 md:px-6">
            <IconSearch className="pointer-events-none absolute top-1/2 left-7 size-4 -translate-y-1/2 text-muted-foreground md:left-9" />
            <Input
              type="search"
              placeholder="Search modules…"
              aria-label="Search modules"
              // Typing is what a gallery is for, so the field is ready as it opens.
              // oxlint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setOpened(null);
              }}
              className="pl-9"
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 md:p-6">
            {opened ? (
              <ModuleDetail offer={offerOf(opened)} onBack={() => setOpened(null)} />
            ) : shown.length === 0 ? (
              <p className="py-16 text-center text-sm text-muted-foreground">
                No module matches “{search.trim()}”.
              </p>
            ) : (
              <div className="flex flex-col gap-7">
                {shown.map((section) => (
                  <section
                    key={section.key}
                    aria-label={section.label}
                    className="flex flex-col gap-3"
                  >
                    <h3 className="text-xs font-medium text-muted-foreground">{section.label}</h3>
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3">
                      {section.keys.map((key) => (
                        <ModuleCard key={key} offer={offerOf(key)} onOpen={() => setOpened(key)} />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </DialogContent>
  );
}
