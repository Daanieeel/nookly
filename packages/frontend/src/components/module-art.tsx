import type { ReactNode } from "react";
import type { ModuleKey } from "#/lib/store/nav.ts";
import { cn } from "@nookly/ui/lib/utils";

/// One small picture per module for the module gallery, drawn as the module looks once it is
/// in use: a board, a page, a timetable. All on the same 240 by 112 canvas, in the neutral
/// surfaces of the app and the module's own color (`--module-color`, set on a parent), so the
/// cards of the gallery tell each other apart at a glance. A new module has to be drawn here.

type Part = { x: number; y: number };

/// A surface: the card, window or page things are drawn on.
function Panel({
  x,
  y,
  w,
  h,
  r = 8,
  className,
}: Part & { w: number; h: number; r?: number; className?: string }) {
  return (
    <rect
      x={x}
      y={y}
      width={w}
      height={h}
      rx={r}
      className={cn("fill-card stroke-border", className)}
    />
  );
}

/// A line of text, as a bar: `strong` for a title, `accent` in the module's color.
function Bar({
  x,
  y,
  w,
  h = 4,
  tone = "text",
}: Part & { w: number; h?: number; tone?: "text" | "soft" | "strong" | "accent" | "tint" }) {
  const fill = {
    text: "fill-muted-foreground/35",
    soft: "fill-muted-foreground/20",
    strong: "fill-foreground/60",
    accent: "fill-(--module-color)",
    tint: "fill-(--module-color)/25",
  }[tone];
  return <rect x={x} y={y} width={w} height={h} rx={h / 2} className={fill} />;
}

function Dot({ x, y, r = 3, tone = "accent" }: Part & { r?: number; tone?: "accent" | "soft" }) {
  return (
    <circle
      cx={x}
      cy={y}
      r={r}
      className={tone === "accent" ? "fill-(--module-color)" : "fill-muted-foreground/25"}
    />
  );
}

/// A check mark, for a done box.
function Tick({ x, y }: Part) {
  return (
    <path
      d={`M${x + 2} ${y + 5.5}l2.5 2.5l4.5 -5.5`}
      className="fill-none stroke-background"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

function Tasks() {
  const columns = [14, 86, 158];
  return (
    <>
      {columns.map((x, column) => (
        <g key={x}>
          <Dot x={x + 6} y={14} tone={column === 0 ? "soft" : "accent"} />
          <Bar x={x + 14} y={12} w={26} tone="strong" />
          {[0, 1, 2].slice(0, column === 2 ? 1 : 3).map((row) => {
            const y = 26 + row * 30;
            const done = column === 2;
            return (
              <g key={row}>
                <Panel
                  x={x}
                  y={y}
                  w={68}
                  h={24}
                  r={6}
                  className={done ? "fill-(--module-color)/15" : ""}
                />
                <Bar x={x + 8} y={y + 7} w={42} tone={done ? "strong" : "text"} />
                <Bar x={x + 8} y={y + 15} w={26} tone="soft" />
                {row === 0 && column === 1 && <Dot x={x + 58} y={y + 12} />}
              </g>
            );
          })}
        </g>
      ))}
    </>
  );
}

function Notes() {
  return (
    <>
      <Panel x={46} y={10} w={148} h={120} />
      <Bar x={62} y={26} w={72} h={7} tone="strong" />
      <Bar x={62} y={42} w={116} />
      <Bar x={62} y={52} w={104} />
      <Bar x={62} y={62} w={112} />
      <rect x={62} y={76} width={116} height={24} rx={4} className="fill-(--module-color)/15" />
      <rect x={62} y={76} width={3} height={24} rx={1.5} className="fill-(--module-color)" />
      <Bar x={72} y={84} w={72} tone="accent" />
      <Bar x={72} y={92} w={52} tone="tint" />
    </>
  );
}

function Jots() {
  return (
    <>
      <g transform="rotate(-7 80 60)">
        <Panel x={36} y={20} w={88} h={70} />
        <Bar x={46} y={32} w={44} tone="strong" />
        <Bar x={46} y={44} w={68} />
        <Bar x={46} y={54} w={58} />
        <Bar x={46} y={64} w={34} />
      </g>
      <g transform="rotate(6 160 64)">
        <Panel x={116} y={26} w={88} h={74} className="fill-(--module-color)/15" />
        <Bar x={126} y={38} w={50} tone="accent" />
        <Bar x={126} y={50} w={68} tone="text" />
        <Bar x={126} y={60} w={54} tone="text" />
        <rect x={126} y={72} width={2} height={12} rx={1} className="fill-(--module-color)" />
      </g>
    </>
  );
}

function Calendar() {
  const columns = [0, 1, 2, 3, 4, 5, 6];
  const rows = [0, 1, 2, 3];
  return (
    <>
      <Panel x={30} y={8} w={180} h={116} />
      <Bar x={44} y={20} w={46} h={6} tone="strong" />
      <Dot x={190} y={23} tone="soft" />
      <Dot x={176} y={23} tone="soft" />
      {rows.map((row) =>
        columns.map((column) => {
          const x = 50 + column * 23.3;
          const y = 48 + row * 18;
          return row === 1 && column === 3 ? (
            <circle
              key={`${row}-${column}`}
              cx={x}
              cy={y}
              r={8}
              className="fill-(--module-color)"
            />
          ) : (
            <Dot key={`${row}-${column}`} x={x} y={y} r={2} tone="soft" />
          );
        }),
      )}
      <rect x={97} y={77} width={70} height={9} rx={4.5} className="fill-(--module-color)/30" />
      <Bar x={104} y={80} w={34} h={3} tone="accent" />
    </>
  );
}

function Courses() {
  return (
    <>
      <Panel x={26} y={12} w={188} h={110} />
      <path
        d="M26 42V20a8 8 0 0 1 8-8h172a8 8 0 0 1 8 8v22z"
        className="fill-(--module-color)/25"
      />
      <Bar x={40} y={22} w={72} h={7} tone="accent" />
      <Bar x={40} y={33} w={44} tone="text" />
      {[0, 1, 2].map((chip) => (
        <rect
          key={chip}
          x={40 + chip * 48}
          y={54}
          width={40}
          height={12}
          rx={6}
          className="fill-(--module-color)/15"
        />
      ))}
      <Bar x={40} y={78} w={160} h={6} tone="soft" />
      <Bar x={40} y={78} w={104} h={6} tone="accent" />
      <Bar x={40} y={94} w={110} />
      <Bar x={40} y={104} w={80} tone="soft" />
    </>
  );
}

function Sessions() {
  const blocks = [
    { column: 0, y: 28, h: 26 },
    { column: 1, y: 52, h: 38 },
    { column: 2, y: 30, h: 44 },
    { column: 3, y: 64, h: 26 },
    { column: 4, y: 40, h: 32 },
  ];
  return (
    <>
      <Panel x={14} y={8} w={212} h={116} />
      {[34, 56, 78, 100].map((y) => (
        <line key={y} x1={22} x2={218} y1={y} y2={y} className="stroke-border" />
      ))}
      {[0, 1, 2, 3, 4].map((column) => (
        <Bar key={column} x={28 + column * 39} y={16} w={20} tone="soft" />
      ))}
      {blocks.map(({ column, y, h }) => (
        <g key={column}>
          <rect
            x={26 + column * 39}
            y={y}
            width={32}
            height={h}
            rx={4}
            className="fill-(--module-color)/25"
          />
          <rect
            x={26 + column * 39}
            y={y}
            width={3}
            height={h}
            rx={1.5}
            className="fill-(--module-color)"
          />
          <Bar x={33 + column * 39} y={y + 6} w={20} tone="accent" />
        </g>
      ))}
    </>
  );
}

function Exams() {
  return (
    <>
      <circle cx={74} cy={62} r={34} className="fill-card stroke-border" />
      <circle
        cx={74}
        cy={62}
        r={28}
        className="fill-none stroke-muted-foreground/15"
        strokeWidth={8}
      />
      <circle
        cx={74}
        cy={62}
        r={28}
        className="fill-none stroke-(--module-color)"
        strokeWidth={8}
        strokeLinecap="round"
        strokeDasharray="118 176"
        transform="rotate(-90 74 62)"
      />
      <Bar x={62} y={56} w={24} h={8} tone="strong" />
      <Bar x={66} y={70} w={16} tone="soft" />
      {[0, 1].map((row) => (
        <g key={row}>
          <Panel x={126} y={22 + row * 38} w={92} h={30} r={6} />
          <Bar x={136} y={32 + row * 38} w={44} tone="strong" />
          <Bar x={136} y={41 + row * 38} w={30} tone="soft" />
          <rect
            x={190}
            y={30 + row * 38}
            width={20}
            height={12}
            rx={6}
            className={row === 0 ? "fill-(--module-color)" : "fill-(--module-color)/20"}
          />
        </g>
      ))}
    </>
  );
}

function Decks() {
  return (
    <>
      <g transform="rotate(-12 120 64)">
        <Panel x={70} y={18} w={100} h={74} className="fill-(--module-color)/10" />
      </g>
      <g transform="rotate(-5 120 64)">
        <Panel x={70} y={18} w={100} h={74} className="fill-(--module-color)/15" />
      </g>
      <g transform="rotate(3 120 64)">
        <Panel x={70} y={18} w={100} h={74} />
        <rect x={70} y={18} width={100} height={6} rx={3} className="fill-(--module-color)" />
        <circle cx={120} cy={52} r={14} className="fill-(--module-color)/20" />
        <Bar x={110} y={50} w={20} h={5} tone="accent" />
        <Bar x={98} y={74} w={44} tone="text" />
      </g>
    </>
  );
}

function Assignments() {
  return (
    <>
      <Panel x={22} y={10} w={196} h={120} />
      {[0, 1, 2].map((row) => {
        const y = 22 + row * 32;
        const done = row === 0;
        return (
          <g key={row}>
            <rect
              x={34}
              y={y}
              width={12}
              height={12}
              rx={3}
              className={done ? "fill-(--module-color)" : "fill-none stroke-muted-foreground/40"}
            />
            {done && <Tick x={34} y={y} />}
            <Bar x={56} y={y + 1} w={done ? 64 : 84} tone={done ? "text" : "strong"} />
            <Bar x={56} y={y + 9} w={44} tone="soft" />
            <rect
              x={170}
              y={y}
              width={36}
              height={12}
              rx={6}
              className={row === 1 ? "fill-(--module-color)" : "fill-(--module-color)/20"}
            />
          </g>
        );
      })}
    </>
  );
}

function Files() {
  const tiles = [
    { x: 30, y: 24, tone: "fill-(--module-color)/25" },
    { x: 96, y: 36, tone: "fill-(--module-color)/12" },
    { x: 162, y: 20, tone: "fill-muted" },
  ];
  return (
    <>
      {tiles.map(({ x, y, tone }) => (
        <g key={x}>
          <path
            d={`M${x} ${y + 6}a6 6 0 0 1 6-6h26l14 14v52a6 6 0 0 1-6 6h-34a6 6 0 0 1-6-6z`}
            className={cn("stroke-border", tone)}
          />
          <path d={`M${x + 32} ${y}v10a4 4 0 0 0 4 4h10`} className="fill-card stroke-border" />
          <Bar x={x + 8} y={y + 26} w={32} tone="text" />
          <Bar x={x + 8} y={y + 36} w={24} tone="soft" />
          <Bar x={x + 8} y={y + 46} w={28} tone={x === 30 ? "accent" : "soft"} />
        </g>
      ))}
    </>
  );
}

function Bookmarks() {
  return (
    <>
      {[22, 126].map((x, index) => (
        <g key={x}>
          <Panel x={x} y={14} w={92} h={104} />
          <rect
            x={x + 6}
            y={20}
            width={80}
            height={44}
            rx={5}
            className={index === 0 ? "fill-(--module-color)/25" : "fill-(--module-color)/12"}
          />
          <path
            d={`M${x + 6} ${index === 0 ? 58 : 52}l24 -20l18 14l14 -8l24 18v6a5 5 0 0 1-5 5h-70a5 5 0 0 1-5-5z`}
            className="fill-(--module-color)/30"
          />
          <Dot x={x + 14} y={78} r={5} />
          <Bar x={x + 24} y={75} w={44} tone="strong" />
          <Bar x={x + 8} y={90} w={72} />
          <Bar x={x + 8} y={100} w={48} tone="soft" />
        </g>
      ))}
    </>
  );
}

function Recipes() {
  return (
    <>
      <circle cx={72} cy={62} r={40} className="fill-card stroke-border" />
      <circle cx={72} cy={62} r={30} className="fill-(--module-color)/15 stroke-border" />
      {[
        [60, 54, 6],
        [80, 52, 5],
        [70, 70, 7],
        [86, 68, 4],
        [58, 72, 4],
      ].map(([x, y, r]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={r} className="fill-(--module-color)/60" />
      ))}
      {[0, 1, 2, 3].map((row) => (
        <g key={row}>
          <Dot x={134} y={32 + row * 20} r={3} tone={row === 3 ? "soft" : "accent"} />
          <Bar
            x={144}
            y={30 + row * 20}
            w={[62, 48, 56, 40][row]!}
            tone={row === 3 ? "soft" : "text"}
          />
        </g>
      ))}
    </>
  );
}

function Grades() {
  const heights = [30, 44, 38, 56, 50, 64];
  return (
    <>
      <Panel x={22} y={10} w={196} h={120} />
      <Bar x={36} y={22} w={56} h={6} tone="strong" />
      <rect x={168} y={18} width={36} height={16} rx={8} className="fill-(--module-color)/20" />
      <Bar x={176} y={24} w={20} tone="accent" />
      {heights.map((h, index) => (
        <rect
          key={index}
          x={38 + index * 28}
          y={104 - h}
          width={18}
          height={h}
          rx={4}
          className={
            index === heights.length - 1 ? "fill-(--module-color)" : "fill-(--module-color)/25"
          }
        />
      ))}
      <polyline
        points="47,60 75,46 103,54 131,32 159,40 187,22"
        className="fill-none stroke-foreground/50"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="3 3"
      />
    </>
  );
}

function Moodle() {
  return (
    <>
      <Panel x={16} y={10} w={208} h={116} />
      <path
        d="M16 30V18a8 8 0 0 1 8-8h192a8 8 0 0 1 8 8v12z"
        className="fill-(--module-color)/25"
      />
      {[26, 36, 46].map((x) => (
        <Dot key={x} x={x} y={20} r={2.5} tone="soft" />
      ))}
      <Bar x={70} y={17} w={80} h={6} tone="soft" />
      {[0, 1, 2].map((row) => (
        <g key={row}>
          <rect
            x={30}
            y={42 + row * 24}
            width={28}
            height={16}
            rx={4}
            className="fill-(--module-color)/20"
          />
          <Bar x={66} y={45 + row * 24} w={[84, 70, 92][row]!} tone="strong" />
          <Bar x={66} y={53 + row * 24} w={[52, 60, 40][row]!} tone="soft" />
        </g>
      ))}
      <rect x={176} y={42} width={34} height={12} rx={6} className="fill-(--module-color)" />
    </>
  );
}

function Semesters() {
  return (
    <>
      {[0, 1, 2].map((row) => (
        <g key={row}>
          <Panel x={30} y={14 + row * 34} w={180} h={28} r={7} />
          <Dot x={46} y={28 + row * 34} r={5} tone={row === 0 ? "accent" : "soft"} />
          <Bar x={60} y={25 + row * 34} w={56} tone="strong" />
          <Bar x={60} y={33 + row * 34} w={36} tone="soft" />
          <Bar x={140} y={26 + row * 34} w={56} h={6} tone="soft" />
          <Bar x={140} y={26 + row * 34} w={[56, 34, 14][row]!} h={6} tone="accent" />
        </g>
      ))}
    </>
  );
}

const DRAWINGS = {
  tasks: Tasks,
  notes: Notes,
  jots: Jots,
  calendar: Calendar,
  courses: Courses,
  semesters: Semesters,
  sessions: Sessions,
  exams: Exams,
  decks: Decks,
  assignments: Assignments,
  files: Files,
  bookmarks: Bookmarks,
  recipes: Recipes,
  grades: Grades,
  moodle: Moodle,
} satisfies Record<ModuleKey, () => ReactNode>;

/// The picture of a module, on the canvas all of them share. The color comes from
/// `--module-color`, set by the card or page around it.
export function ModuleDrawing({ moduleKey }: { moduleKey: ModuleKey }) {
  const Drawing = DRAWINGS[moduleKey];
  return (
    <svg
      aria-hidden
      viewBox="0 0 240 112"
      preserveAspectRatio="xMidYMid meet"
      className="size-full"
      strokeWidth={1}
    >
      <Drawing />
    </svg>
  );
}
