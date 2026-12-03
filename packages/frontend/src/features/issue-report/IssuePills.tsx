import { type ComponentProps, type ReactNode, useState } from "react";
import { type Icon, IconCheck } from "#/components/icons.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "@nookly/ui/components/popover";
import { cn } from "@nookly/ui/lib/utils";
import { PROPERTY_PILL } from "#/features/tasks/task-properties.tsx";

/// The pill under the body of the issue dialog: its icon and label, in the foreground once
/// it holds an answer, red when it still needs one.
function Pill({
  icon,
  label,
  filled,
  invalid,
  tone,
  ...props
}: ComponentProps<"button"> & {
  icon: ReactNode;
  label: string;
  filled: boolean;
  invalid: boolean;
  /// A text colour for the whole pill, in place of the muted grey.
  tone?: string;
}) {
  return (
    <button
      {...props}
      type="button"
      className={cn(PROPERTY_PILL, tone, invalid && "border-destructive")}
    >
      {icon}
      <span className={cn("truncate", filled && !tone && "text-foreground")}>{label}</span>
    </button>
  );
}

/// A longer answer (steps to reproduce, the proposed solution) typed in a popover.
export function TextPill({
  icon,
  label,
  value,
  onChange,
  invalid = false,
  placeholder,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  placeholder?: string;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Pill
          icon={icon}
          label={label}
          filled={value.trim() !== ""}
          invalid={invalid}
          aria-label={`Change ${label}`}
        />
      </PopoverTrigger>
      <PopoverContent className="w-80 p-2">
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={label}
          rows={5}
          className="w-full resize-none bg-transparent p-1 text-sm outline-none placeholder:text-muted-foreground/60"
        />
      </PopoverContent>
    </Popover>
  );
}

/// One option, or several, picked from a short list in a popover.
export function ChoicePill({
  icon,
  label,
  options,
  selected,
  onChange,
  icons,
  tones,
  pillLabels,
  multiple = false,
  invalid = false,
}: {
  icon: ReactNode;
  label: string;
  options: readonly string[];
  selected: string[];
  onChange: (selected: string[]) => void;
  /// An icon for each option, drawn before its name.
  icons?: Record<string, Icon>;
  /// A colour for each option: on its icon in the list, and on the whole pill once it is picked.
  tones?: Record<string, string>;
  /// What the pill reads once an option is picked, where the option alone would not say enough.
  pillLabels?: Record<string, string>;
  multiple?: boolean;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);

  function toggle(option: string) {
    if (!multiple) {
      onChange([option]);
      setOpen(false);
      return;
    }
    onChange(
      selected.includes(option) ? selected.filter((o) => o !== option) : [...selected, option],
    );
  }

  const only = !multiple ? selected[0] : undefined;
  const PickedIcon = only ? icons?.[only] : undefined;
  const shown =
    selected.length === 0
      ? label
      : selected.length > 2
        ? `${selected.length} areas`
        : selected.map((option) => pillLabels?.[option] ?? option).join(", ");
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Pill
          icon={PickedIcon ? <PickedIcon size={14} className="shrink-0 text-current" /> : icon}
          label={shown}
          filled={selected.length > 0}
          invalid={invalid}
          tone={only ? tones?.[only] : undefined}
          aria-label={`Change ${label}`}
        />
      </PopoverTrigger>
      <PopoverContent className="max-h-72 w-52 overflow-y-auto p-1">
        {options.map((option) => {
          const OptionIcon = icons?.[option];
          return (
            <button
              key={option}
              type="button"
              aria-pressed={selected.includes(option)}
              onClick={() => toggle(option)}
              className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-sm px-2 text-left text-ui hover:bg-accent"
            >
              {OptionIcon && (
                <OptionIcon
                  size={16}
                  className={cn("shrink-0", tones?.[option] ?? "text-foreground")}
                />
              )}
              <span className="flex-1">{option}</span>
              {selected.includes(option) && <IconCheck size={14} />}
            </button>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}
