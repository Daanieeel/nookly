import { CARD_CLASSES } from "@nookly/ui/classes";
import { cn } from "@nookly/ui/lib/utils";
import { dictionary } from "@/content";
import type { Locale } from "@/lib/i18n";

/// The soft colours a course without a banner gets, as `CourseArt` hands them out.
const PALETTES = [
  "from-accent-green/30 to-accent-blue/20",
  "from-accent-pink/30 to-accent-purple/20",
  "from-accent-yellow/30 to-accent-pink/20",
  "from-accent-purple/30 to-accent-blue/20",
];

/// The Moodle module's courses page: the welcome card with Moodle's mark, then the courses that
/// are on, each under its banner with its short name and how far along it is.
export function MoodleMock({ locale, className }: { locale: Locale; className?: string }) {
  const m = dictionary(locale).stage.moodle;
  return (
    <div aria-hidden className={cn("flex flex-col gap-5 p-5 select-none", className)}>
      <header className={cn(CARD_CLASSES, "flex-row items-center gap-4 p-4")}>
        <div className="flex size-12 shrink-0 items-center justify-center rounded-xl border bg-raised shadow-control">
          {/* oxlint-disable-next-line nextjs/no-img-element -- a static export has no image server */}
          <img src="/brands/moodle.svg" alt="" className="size-8" />
        </div>
        <div className="flex min-w-0 flex-col">
          <h1 className="truncate text-xl font-semibold tracking-tight">{m.welcome}</h1>
          <p className="truncate text-sm text-muted-foreground">
            {m.site} · {m.count}
          </p>
        </div>
      </header>
      <section className="flex flex-col gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          {m.now}
          <span className="text-xs font-normal text-muted-foreground">{m.courses.length}</span>
        </h2>
        <ul className="grid grid-cols-2 gap-4">
          {m.courses.map((course, i) => (
            <li key={course.short} className={cn(CARD_CLASSES, "gap-0 overflow-hidden")}>
              <div className={cn("relative h-24 bg-linear-to-br", PALETTES[i % PALETTES.length])}>
                <span className="absolute top-3 left-3 rounded-md border bg-raised px-2 py-0.5 text-xs font-medium shadow-control">
                  {course.short}
                </span>
              </div>
              <div className="flex flex-col gap-3 p-4">
                <span className="line-clamp-2 text-sm/snug font-semibold">{course.full}</span>
                <span className="text-xs text-muted-foreground">
                  {m.started} {course.started}
                </span>
                <span className="flex items-center gap-2">
                  <progress
                    value={course.progress}
                    max={100}
                    className="h-1.5 flex-1 appearance-none overflow-hidden rounded-full bg-muted [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-positive"
                  />
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {course.progress}% {m.done}
                  </span>
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
