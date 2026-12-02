import type { CSSProperties, ReactNode } from "react";
import { buttonVariants } from "@nookly/ui/classes";
import { cn } from "@nookly/ui/lib/utils";
import type { Tone } from "@/content/stage";

/// The label colours of the sample, as the app's palette gives them.
export const TONE_COLORS = {
  red: "#ef4444",
  cyan: "#0ea5e9",
  purple: "#a855f7",
  indigo: "#6366f1",
  orange: "#f59e0b",
  green: "#22c55e",
} satisfies Record<Tone, string>;

/// The Study Space's colour, the one its folder and chips wear.
export const STUDY = TONE_COLORS.indigo;

/// A label as the lists draw it: a dot in the label's colour on a quiet outlined chip.
export function LabelChip({ name, tone }: { name: string; tone: Tone }) {
  return (
    <span
      className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md border border-(--tone)/40 bg-(--tone)/10 px-2 text-xs text-foreground"
      // SAFETY: `--tone` only ever receives one of `TONE_COLORS`.
      style={{ "--tone": TONE_COLORS[tone] } as CSSProperties}
    >
      <span className="size-2 rounded-full bg-(--tone)" />
      {name}
    </span>
  );
}

/// The quiet chip a size or a count sits in.
export function MetaChip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-border bg-background/40 px-2 text-xs",
        className,
      )}
    >
      {children}
    </span>
  );
}

/// The app's secondary and primary buttons, as the pages' headers draw them.
export function HeaderButton({
  children,
  primary = false,
  className,
}: {
  children: ReactNode;
  primary?: boolean;
  className?: string;
}) {
  return (
    <span
      data-glass-group=""
      className={cn(
        buttonVariants({ variant: primary ? "default" : "secondary", size: "sm" }),
        "h-8",
        className,
      )}
    >
      {children}
    </span>
  );
}

const PIECE = /(\*\*.+?\*\*|\[\[.+?\]\])/;
const EMOJI = /(\p{Extended_Pictographic}️?)/u;

/// The sentence the Dashboard opens with. `**bold**` is a figure in the text colour,
/// `[[name]]` an assignment's chip; the rest is the quiet connecting words, with the emoji
/// left in full colour.
export function Briefing({
  greeting,
  text,
  chipIcon,
  className,
}: {
  greeting: string;
  text: string;
  chipIcon: ReactNode;
  className?: string;
}) {
  return (
    <p className={cn("text-xl/relaxed", className)}>
      <span className="font-semibold">{greeting}</span>{" "}
      {text.split(PIECE).map((piece, i) => {
        if (piece.startsWith("**")) {
          return (
            <span key={i} className="font-semibold">
              {piece.slice(2, -2)}
            </span>
          );
        }
        if (piece.startsWith("[[")) {
          return (
            <span
              key={i}
              className="inline-flex items-center gap-1 rounded-md bg-accent px-1.5 align-[0.05em] text-[0.85em] font-semibold"
            >
              {chipIcon}
              {piece.slice(2, -2)}
            </span>
          );
        }
        return piece.split(EMOJI).map((bit, j) =>
          EMOJI.test(bit) ? (
            <span key={`${i}-${j}`}>{bit}</span>
          ) : (
            <span key={`${i}-${j}`} className="text-foreground/45">
              {bit}
            </span>
          ),
        );
      })}
    </p>
  );
}

/// The ring of a course's progress line: blue and part drawn once something is done, grey
/// while nothing is.
export function ProgressRing({ done }: { done: boolean }) {
  return (
    <span
      className={cn(
        "size-4 shrink-0 rounded-full border-2",
        done ? "border-accent-blue border-r-transparent" : "border-muted-foreground/50",
      )}
    />
  );
}

/// A course's cover: its gradient on the desktop, the same colour softened on a touch screen.
export function coverStyle([from, to]: readonly [string, string], soft: boolean): CSSProperties {
  return soft
    ? {
        background: `color-mix(in srgb, ${from} 28%, white)`,
      }
    : { backgroundImage: `linear-gradient(120deg, ${from}, ${to})` };
}
