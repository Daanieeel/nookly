"use client";

import {
  type ComponentType,
  type ReactNode,
  memo,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "@nookly/ui/components/button";
import { IconInput } from "@nookly/ui/components/icon-input";
import { Tabs, TabsList, TabsTrigger } from "@nookly/ui/components/tabs";
import { cn } from "@nookly/ui/lib/utils";
import { useWindowedGrid } from "./use-windowed-grid";
import type { Dictionary } from "@/content";
import { CheckIcon, CopyIcon, SearchIcon } from "@/components/icons";

/// One choice the visitor can make about how every icon is drawn, shown as a row of
/// buttons. What it means is up to the pack's adapter.
interface BrowserOption {
  id: string;
  label: string;
  values: { value: string; label: string }[];
  initial: string;
}

interface BrowserIcon {
  /// What the package exports it as: `CalendarIcon`.
  name: string;
  Icon: ComponentType<{ size?: number }>;
}

export interface BrowserFamily {
  id: string;
  label: string;
  icons: BrowserIcon[];
}

/// What the browser needs from an icon pack. A new pack brings its own adapter; the page,
/// the search and the inspector are the same for all of them.
export interface PackAdapter {
  /// What the snippets import from.
  module: string;
  families: BrowserFamily[];
  sizes: number[];
  initialSize: number;
  options: BrowserOption[];
  /// Draws the icons inside with the chosen options. `detail` is the one big picture, which
  /// may be drawn richer than the hundreds of tiles in the grid.
  wrap: (options: Record<string, string>, children: ReactNode, detail: boolean) => ReactNode;
  /// The ground the icons are drawn for: the page's own, or a fixed light or dark one.
  surface: (options: Record<string, string>) => "auto" | "light" | "dark";
  /// A CSS color for the icons, for the packs that draw in the color around them.
  tint?: (options: Record<string, string>) => string | undefined;
}

type Text = Dictionary["openSource"]["browser"];

/// `CalendarClockIcon` as the words people search for: `calendar clock`.
const words = (name: string) =>
  name
    .replace(/Icon$/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase();

const SURFACES = {
  auto: { grid: "bg-card", tile: "hover:bg-accent", picked: "bg-accent", text: "text-foreground" },
  light: {
    grid: "bg-white",
    tile: "hover:bg-black/5",
    picked: "bg-black/8",
    text: "text-neutral-900",
  },
  dark: {
    grid: "bg-[#121214]",
    tile: "hover:bg-white/8",
    picked: "bg-white/12",
    text: "text-neutral-100",
  },
};

/// How long "Copied" stays on a button.
const COPIED_MS = 1800;

/// An icon pack's pictures: search them, narrow them to a family, change how they are drawn,
/// and open one for the code that uses it.
export function IconBrowser({ adapter, text }: { adapter: PackAdapter; text: Text }) {
  const [query, setQuery] = useState("");
  const [family, setFamily] = useState("all");
  const [size, setSize] = useState(adapter.initialSize);
  const [chosen, setChosen] = useState(
    Object.fromEntries(adapter.options.map((option) => [option.id, option.initial])),
  );
  const [picked, setPicked] = useState<string | null>(null);
  const deferred = useDeferredValue(query);

  const all = useMemo(
    () =>
      adapter.families.flatMap((f) =>
        f.icons.map((icon) => ({ ...icon, family: f.id, words: words(icon.name) })),
      ),
    [adapter],
  );
  const shown = useMemo(() => {
    const tokens = deferred.toLowerCase().split(/\s+/).filter(Boolean);
    return all.filter(
      (icon) =>
        (family === "all" || icon.family === family) &&
        tokens.every(
          (token) => icon.words.includes(token) || icon.name.toLowerCase().includes(token),
        ),
    );
  }, [all, deferred, family]);
  const current = all.find((icon) => icon.name === picked) ?? null;
  const surface = SURFACES[adapter.surface(chosen)];
  const tint = adapter.tint?.(chosen);
  const grid = useWindowedGrid(shown.length);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4">
        <IconInput
          icon={SearchIcon}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={text.searchPlaceholder(all.length)}
          aria-label={text.search}
        />
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <Segmented
            label={text.size}
            value={String(size)}
            onChange={(value) => setSize(Number(value))}
            values={adapter.sizes.map((s) => ({ value: String(s), label: String(s) }))}
          />
          {adapter.options.map((option) => (
            <Segmented
              key={option.id}
              label={option.label}
              value={chosen[option.id] ?? option.initial}
              onChange={(value) => setChosen((now) => ({ ...now, [option.id]: value }))}
              values={option.values}
            />
          ))}
        </div>
        <div role="group" aria-label={text.family} className="flex flex-wrap gap-1.5">
          <FamilyChip active={family === "all"} onClick={() => setFamily("all")}>
            {text.all}
          </FamilyChip>
          {adapter.families.map((f) => (
            <FamilyChip key={f.id} active={family === f.id} onClick={() => setFamily(f.id)}>
              {f.label}
              <span className="text-muted-foreground tabular-nums">{f.icons.length}</span>
            </FamilyChip>
          ))}
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section
          aria-label={text.results(shown.length)}
          className={cn(
            "min-h-64 rounded-2xl border border-border p-2",
            surface.grid,
            surface.text,
          )}
        >
          <p className="sr-only" aria-live="polite">
            {text.results(shown.length)}
          </p>
          {shown.length === 0 ? (
            <p className="px-4 py-16 text-center text-sm text-muted-foreground">
              {text.empty(deferred.trim())}
            </p>
          ) : (
            <ul
              ref={grid.ref}
              className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-1"
              style={{
                gridTemplateColumns: grid.cols ? `repeat(${grid.cols}, minmax(0, 1fr))` : undefined,
                paddingTop: grid.padTop,
                paddingBottom: grid.padBottom,
              }}
            >
              {adapter.wrap(
                chosen,
                shown
                  .slice(grid.from, grid.to)
                  .map(({ name, Icon }) => (
                    <Tile
                      key={name}
                      name={name}
                      Icon={Icon}
                      size={size}
                      tint={tint}
                      className={name === picked ? surface.picked : surface.tile}
                      pressed={name === picked}
                      onPick={setPicked}
                    />
                  )),
                false,
              )}
            </ul>
          )}
        </section>

        <Inspector
          adapter={adapter}
          text={text}
          chosen={chosen}
          surface={surface}
          tint={tint}
          name={current?.name ?? null}
          Icon={current?.Icon ?? null}
          size={size}
        />
      </div>
    </div>
  );
}

/// One icon of the grid. Picking one draws only the two tiles that change, not hundreds.
const Tile = memo(function Tile({
  name,
  Icon,
  size,
  tint,
  className,
  pressed,
  onPick,
}: {
  name: string;
  Icon: BrowserIcon["Icon"];
  size: number;
  tint: string | undefined;
  className: string;
  pressed: boolean;
  onPick: (name: string) => void;
}) {
  return (
    <li className="contain-[layout_paint] [content-visibility:auto] [contain-intrinsic-size:auto_104px]">
      <button
        type="button"
        onClick={() => onPick(name)}
        aria-pressed={pressed}
        className={cn(
          "flex h-[104px] w-full flex-col items-center justify-center gap-2.5 rounded-xl px-1 transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
          className,
        )}
      >
        <span className="flex h-12 items-center justify-center" style={{ color: tint }}>
          <Icon size={size} />
        </span>
        <span className="w-full truncate text-center text-xs opacity-70">
          {name.replace(/Icon$/, "")}
        </span>
      </button>
    </li>
  );
});

function Segmented({
  label,
  value,
  values,
  onChange,
}: {
  label: string;
  value: string;
  values: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      <Tabs value={value} onValueChange={onChange}>
        <TabsList size="sm" aria-label={label}>
          {values.map((v) => (
            <TabsTrigger key={v.value} value={v.value} size="sm">
              {v.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
    </div>
  );
}

function FamilyChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition-colors",
        active
          ? "bg-accent text-accent-foreground"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

/// The picked icon, large, with the code that uses it.
function Inspector({
  adapter,
  text,
  chosen,
  surface,
  tint,
  name,
  Icon,
  size,
}: {
  adapter: PackAdapter;
  text: Text;
  chosen: Record<string, string>;
  surface: (typeof SURFACES)[keyof typeof SURFACES];
  tint: string | undefined;
  name: string | null;
  Icon: BrowserIcon["Icon"] | null;
  size: number;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  function copy(kind: string, value: string | null) {
    if (!value) return;
    void navigator.clipboard?.writeText(value).catch(() => {});
    setCopied(kind);
  }

  /// The drawn picture as a file of its own, without the attributes the pack uses to style it.
  function svg() {
    const drawn = stage.current?.querySelector("svg")?.cloneNode(true);
    if (!(drawn instanceof SVGElement)) return null;
    for (const attribute of [...drawn.attributes]) {
      if (/^data-(glass|pebble|duotone)/.test(attribute.name))
        drawn.removeAttribute(attribute.name);
    }
    return drawn.outerHTML;
  }

  const snippet = name
    ? `import { ${name} } from "${adapter.module}";\n\n<${name} size={${size}} />`
    : "";

  return (
    <aside
      aria-label={text.usage}
      className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 lg:sticky lg:top-24"
    >
      {name && Icon ? (
        <>
          <div
            ref={stage}
            // The big picture moves while the pointer is anywhere on its stage.
            data-glass-group=""
            data-pebble-group=""
            data-duotone-group=""
            style={{ color: tint }}
            className={cn(
              "flex h-40 items-center justify-center rounded-xl border border-border",
              surface.grid,
              surface.text,
            )}
          >
            {adapter.wrap(chosen, <Icon size={96} />, true)}
          </div>
          <div className="flex flex-col gap-1">
            <h2 className="font-mono text-sm font-medium break-all">{name}</h2>
            <p className="text-xs text-muted-foreground">{text.hint}</p>
          </div>
          <pre className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs/relaxed">
            <code>{snippet}</code>
          </pre>
          <div className="flex flex-wrap gap-2">
            <CopyAction done={copied === "name"} onClick={() => copy("name", name)}>
              {text.copyName}
            </CopyAction>
            <CopyAction done={copied === "import"} onClick={() => copy("import", snippet)}>
              {text.copyImport}
            </CopyAction>
            <CopyAction done={copied === "svg"} onClick={() => copy("svg", svg())}>
              {text.copySvg}
            </CopyAction>
          </div>
        </>
      ) : (
        <p className="py-8 text-center text-sm text-muted-foreground">{text.pick}</p>
      )}
    </aside>
  );
}

function CopyAction({
  done,
  onClick,
  children,
}: {
  done: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button type="button" variant="secondary" size="sm" onClick={onClick}>
      {done ? <CheckIcon /> : <CopyIcon />}
      {children}
    </Button>
  );
}
