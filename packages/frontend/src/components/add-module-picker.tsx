import { accentInsensitiveFilter } from "#/lib/command-filter.ts";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import {
  StatusAnnouncer,
  StatusIcon,
  statusOf,
  statusTextClass,
} from "#/components/action-feedback.tsx";
import { IconChevronLeft, IconLayoutGridAdd } from "#/components/icons.tsx";
import { Button } from "@nookly/ui/components/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@nookly/ui/components/command";
import { Kbd } from "@nookly/ui/components/kbd";
import { Tooltip, TooltipContent, TooltipTrigger } from "@nookly/ui/components/tooltip";
import { MODULE_DESCRIPTIONS, MODULE_ICONS, MODULE_LABELS, sectionModules } from "#/lib/modules.ts";
import type { ModuleKey } from "#/lib/store/nav.ts";
import { cn } from "@nookly/ui/lib/utils";

/// The searchable list of modules to add, sorted into sections: a header that says which Space
/// they go to, one row per module with an icon chip and a one-line description, found by name
/// or by what they do. Stays put while `onSelect` runs so the picked row can show pending and
/// errors, and calls `onAdded` once it succeeded.
export function AddModulePicker({
  spaceName,
  moduleKeys,
  onSelect,
  onAdded,
  onBack,
}: {
  spaceName: string;
  moduleKeys: ModuleKey[];
  onSelect: (key: ModuleKey) => Promise<void>;
  onAdded: () => void;
  onBack: () => void;
}) {
  const add = useMutation({ mutationFn: (key: ModuleKey) => onSelect(key), onSuccess: onAdded });
  const [search, setSearch] = useState("");
  const sections = sectionModules(moduleKeys);
  return (
    <Command filter={accentInsensitiveFilter}>
      <div className="flex items-center gap-1.5 px-1.5 pt-1.5 pb-0.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="iconSm" aria-label="Back" onClick={onBack}>
              <IconChevronLeft />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top">Back</TooltipContent>
        </Tooltip>
        <p className="min-w-0 truncate text-sm text-muted-foreground">
          <span>Add to</span> <span className="font-medium text-foreground">{spaceName}</span>
        </p>
      </div>
      {sections.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-6 py-8 text-center text-sm text-muted-foreground">
          <span className="flex size-9 items-center justify-center rounded-lg bg-muted">
            <IconLayoutGridAdd className="size-5" />
          </span>
          <p>Every module is already in {spaceName}.</p>
        </div>
      ) : (
        <>
          <CommandInput
            placeholder="Search modules…"
            // Typing is what the picker is for, so the field is ready as it opens.
            // oxlint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            value={search}
            onValueChange={setSearch}
          />
          <CommandList className="max-h-80">
            <CommandEmpty>No module matches “{search.trim()}”.</CommandEmpty>
            {sections.map((section) => (
              <CommandGroup key={section.key} heading={section.label}>
                {section.keys.map((key) => {
                  const Icon = MODULE_ICONS[key];
                  const status = add.variables === key ? statusOf(add) : "idle";
                  const errorText = `Couldn't add ${MODULE_LABELS[key]}, try again`;
                  return (
                    <CommandItem
                      key={key}
                      value={MODULE_LABELS[key]}
                      keywords={[MODULE_DESCRIPTIONS[key]]}
                      onSelect={() => {
                        if (!add.isPending) add.mutate(key);
                      }}
                      className="group/module gap-2.5 py-1.5"
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border bg-background text-muted-foreground shadow-xs">
                        <StatusIcon status={status} idle={<Icon />} />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-sm font-medium text-foreground">
                          {MODULE_LABELS[key]}
                        </span>
                        <span
                          className={cn(
                            "line-clamp-1 text-xs",
                            statusTextClass(status) ?? "text-muted-foreground",
                          )}
                        >
                          {status === "error" ? errorText : MODULE_DESCRIPTIONS[key]}
                        </span>
                      </span>
                      <Kbd
                        aria-hidden
                        className="hidden group-data-[selected=true]/module:inline-flex"
                      >
                        ↵
                      </Kbd>
                      <StatusAnnouncer message={status === "error" ? errorText : null} />
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            ))}
          </CommandList>
        </>
      )}
    </Command>
  );
}
