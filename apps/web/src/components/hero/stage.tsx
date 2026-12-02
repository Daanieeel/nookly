"use client";

import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { IconPlayerPauseFilled, IconPlayerPlayFilled } from "@/components/icons";
import { Tooltip, TooltipContent, TooltipTrigger } from "@nookly/ui/components/tooltip";
import { cn } from "@nookly/ui/lib/utils";
import { dictionary } from "@/content";
import type { Locale } from "@/lib/i18n";
import { Phone, Window } from "./shell";
import type { Point } from "./pointer";
import type { View } from "./stage-views";

/// `tablet` is the iPad upright, `landscape` the iPad on its side once the stage is wide
/// enough for it.
export type Variant = "phone" | "tablet" | "landscape" | "desktop";

/// The tour, in order: each stop is clicked (or tapped) and then shown for `dwell`
/// milliseconds, about twenty seconds in all. `palette` opens search with `⌘K`; `note` then
/// opens the note from its recents, as the app keeps recents in that palette only. The phone
/// has no `⌘K`, so it skips both.
export const TOUR: { view: View | "palette"; dwell: number }[] = [
  { view: "tasks", dwell: 2600 },
  { view: "palette", dwell: 1800 },
  { view: "note", dwell: 2800 },
  { view: "courses", dwell: 2600 },
  { view: "dashboard", dwell: 2600 },
];

/// How long the pointer takes to travel, how long a press lasts, how long a drawer takes.
const MOVE = 1000;
const PRESS = 240;
const DRAWER = 650;

/// How far the frame leans back before the page scrolls, and how small it starts.
const TILT = 14;
const SHRINK = 0.06;

type DeviceSpec = {
  className: string;
  width: number;
  height: number;
  screen: { x: number; y: number; width: number; height: number; radius: number };
  fit: number;
  /// Drawn upright by the library, so it is turned a quarter to lie on its side.
  turned?: boolean;
};

/// The device frames from devices.css (MIT), with where their screens sit, in the CSS
/// pixels the library draws them in. `fit` is the scale that fills the stage's height,
/// used until the stage has been measured.
const DEVICES = {
  phone: {
    className: "device-iphone-14-pro device-black",
    width: 428,
    height: 868,
    screen: { x: 19, y: 19, width: 390, height: 830, radius: 49 },
    fit: 720 / 868,
  },
  tablet: {
    className: "device-ipad-pro device-spacegray",
    width: 560,
    height: 778,
    screen: { x: 27, y: 27, width: 506, height: 724, radius: 11 },
    fit: 760 / 778,
  },
  /// The same frame turned on its side. Its bezel is even all round, so the screen
  /// keeps its inset.
  landscape: {
    className: "device-ipad-pro device-spacegray",
    width: 778,
    height: 560,
    screen: { x: 27, y: 27, width: 724, height: 506, radius: 11 },
    fit: 1,
    turned: true,
  },
} satisfies Record<string, DeviceSpec>;

type DeviceKind = keyof typeof DEVICES;

/// The iPad's screen in points (an 11 inch iPad Pro), upright and on its side. The app is
/// drawn at this size and scaled down onto the frame's smaller screen, so it lays out as
/// on the device.
const IPAD = {
  tablet: { width: 834, height: 1194 },
  landscape: { width: 1194, height: 834 },
};

type Frame = {
  ms: number;
  view: View;
  palette: boolean;
  drawer: boolean;
  pointer: string | null;
  pressed: boolean;
  /// The pointer is on its way to `pointer`, over nothing it could click.
  moving: boolean;
};

/// Every frame of the tour for one layout. The phone and the upright iPad are too narrow
/// for the sidebar beside the page, so they open it as a drawer before each page. The iPad
/// on its side keeps it beside the page, as the app does from 1000 points wide.
export function framesFor(variant: Variant): Frame[] {
  let at: Frame = {
    ms: 2200,
    view: "dashboard",
    palette: false,
    drawer: false,
    pointer: null,
    pressed: false,
    moving: false,
  };
  const frames: Frame[] = [at];
  const push = (next: Partial<Frame>) => {
    at = { ...at, pressed: false, moving: false, ...next };
    frames.push(at);
  };
  const click = (target: string, move = MOVE) => {
    push({ ms: move, pointer: target, moving: true });
    push({ ms: PRESS, pressed: true });
  };
  // The drawer layouts spend time opening it before every page, so they hurry through the rest
  // to keep the whole tour to about twenty seconds.
  const drawer = variant === "phone" || variant === "tablet";
  const hurry = drawer ? 0.7 : 1;
  for (const stop of TOUR) {
    if (variant === "phone" && (stop.view === "palette" || stop.view === "note")) continue;
    const dwell = Math.round(stop.dwell * hurry);
    if (stop.view === "palette") {
      click("search");
      push({ ms: dwell, palette: true });
      continue;
    }
    if (stop.view === "note") {
      click("recent-note");
      push({ ms: dwell, view: "note", palette: false });
      continue;
    }
    if (drawer) {
      click("menu", 800);
      push({ ms: DRAWER, drawer: true });
    }
    click(stop.view, drawer ? 700 : MOVE);
    push({ ms: dwell, view: stop.view, drawer: false });
  }
  return frames;
}

/// Which layout the screen is wide enough for: the phone's, the tablet's or the desktop's.
/// The page draws all three and CSS shows one; this keeps the tour on the visible one.
function useVariant(): Variant {
  const [variant, setVariant] = useState<Variant>("desktop");
  useEffect(() => {
    // jsdom, which the tests run in, has no `matchMedia`.
    const wide = window.matchMedia?.("(min-width: 1024px)");
    const turned = window.matchMedia?.("(min-width: 768px)");
    const medium = window.matchMedia?.("(min-width: 640px)");
    if (!wide || !turned || !medium) return;
    const queries = [wide, turned, medium];
    const update = () =>
      setVariant(
        wide.matches
          ? "desktop"
          : turned.matches
            ? "landscape"
            : medium.matches
              ? "tablet"
              : "phone",
      );
    update();
    for (const query of queries) query.addEventListener("change", update);
    return () => {
      for (const query of queries) query.removeEventListener("change", update);
    };
  }, []);
  return variant;
}

/// Where `el` sits inside `root`, from layout offsets: the frame's lean, the device's
/// scale and the page's scroll do not change it, so the pointer, drawn in the same
/// space, lands on the same spot however it is seen.
export function offsetWithin(el: HTMLElement, root: HTMLElement) {
  let x = 0;
  let y = 0;
  let node: Element | null = el;
  while (node instanceof HTMLElement && node !== root) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent;
  }
  return { x, y };
}

/// What the page lets an icon move inside while the pointer is on it: a group or a button.
const FAMILY = 'button, a[href], [role="button"], [role="option"], [cmdk-item], [data-glass-group]';

/// The element the pointer heads for. The recent note is a row of the palette, found by
/// the value it is listed under.
function findTarget(root: HTMLElement, pointer: string, noteValue: string) {
  if (pointer === "recent-note") {
    return (
      [...root.querySelectorAll<HTMLElement>("[cmdk-item]")].find(
        (item) => item.dataset.value === noteValue,
      ) ?? null
    );
  }
  return root.querySelector<HTMLElement>(`[data-tour-target="${pointer}"]`);
}

/// The hero's demo: Nookly itself, on the screen the visitor has. A pointer (a finger on
/// the phone and the tablet) clicks through the features: Tasks, search, a recent note,
/// the semester and Moodle, then back to the Dashboard. The frame always keeps the same
/// height and clips what does not fit, so nothing on the page moves while it plays. It
/// leans back under the download button and stands up as the page scrolls.
export function HeroStage({ locale }: { locale: Locale }) {
  const t = dictionary(locale).stage;
  const controls = dictionary(locale).hero;
  const noteValue = `recent-${t.palette.note.key}`;
  const variant = useVariant();
  const frames = useMemo(() => framesFor(variant), [variant]);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(true);
  const [reduced, setReduced] = useState(false);
  const [pointer, setPointer] = useState<Point | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // SAFETY: `index` always stays below `frames.length`, which is never zero.
  const frame = frames[index % frames.length]!;

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setReduced(true);
      setPaused(true);
    }
  }, []);

  // A new layout starts its own tour from the top.
  useEffect(() => setIndex(0), [frames]);

  // Only plays while it can be seen.
  useEffect(() => {
    const el = box.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) =>
      setVisible(Boolean(entry?.isIntersecting)),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (paused || !visible) return;
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % frames.length), frame.ms);
    return () => window.clearTimeout(timer);
  }, [paused, visible, frame, frames.length]);

  useLayoutEffect(() => {
    const root = box.current?.querySelector<HTMLElement>(
      `[data-variant="${variant}"] [data-pointer-root]`,
    );
    const target = root && frame.pointer ? findTarget(root, frame.pointer, noteValue) : null;
    if (!root || !target) return;
    const { x, y } = offsetWithin(target, root);
    setPointer({ x: x + target.offsetWidth * 0.5, y: y + target.offsetHeight * 0.55 });
  }, [frame.pointer, frame.palette, variant, noteValue]);

  // The pointer is drawn, so it cannot hover. Where it rests, the target and the groups it sits
  // in are marked instead, and their icons move as they do under a real pointer (`globals.css`).
  useEffect(() => {
    if (reduced || !frame.pointer || frame.moving) return;
    const root = box.current?.querySelector<HTMLElement>(
      `[data-variant="${variant}"] [data-pointer-root]`,
    );
    const target = root ? findTarget(root, frame.pointer, noteValue) : null;
    if (!root || !target) return;
    const family = [target];
    for (let node = target.parentElement; node && node !== root; node = node.parentElement) {
      if (node.matches(FAMILY)) family.push(node);
    }
    for (const el of family) el.setAttribute("data-sim-hover", "");
    return () => {
      for (const el of family) el.removeAttribute("data-sim-hover");
    };
  }, [frame.pointer, frame.moving, frame.palette, variant, noteValue, reduced]);

  const lean = useRef<HTMLDivElement>(null);
  useLean(lean);

  const shell = (here: Variant) => ({
    view: frame.view,
    palette: frame.palette,
    drawer: frame.drawer,
    t,
    locale,
    here: variant === here,
    pointer: variant === here && !reduced ? pointer : null,
    pressed: frame.pressed,
    moving: frame.moving,
  });
  const progress = ((index + 1) / frames.length) * 100;
  const label = paused ? controls.play : controls.pause;

  return (
    <div
      ref={lean}
      // SAFETY: the two custom properties only ever receive an angle and a number.
      style={{ "--stage-tilt": `${TILT}deg`, "--stage-scale": `${1 - SHRINK}` } as CSSProperties}
      // `--frame-w` is how wide the frame is drawn before the lean scales it: the whole
      // stage on the desktop and the iPad on its side, the device's height-fitted width on
      // the phone and the upright iPad (see `Device`).
      className="relative w-full perspective-[1800px] [--frame-w:calc(720px*428/868)] sm:[--frame-w:calc(760px*560/778)] md:[--frame-w:100%]"
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={label}
            // Lined up with the frame's right edge, wherever the lean has drawn it.
            style={{ right: "calc(50% - var(--stage-scale) * min(100%, var(--frame-w)) / 2)" }}
            className="absolute -top-10 z-20 flex h-7 items-center gap-2 rounded-full border border-border bg-card/80 px-2.5 text-muted-foreground shadow-xs backdrop-blur transition-colors hover:text-foreground"
          >
            {paused ? <IconPlayerPlayFilled size={12} /> : <IconPlayerPauseFilled size={12} />}
            <span className="relative h-1 w-16 overflow-hidden rounded-full bg-foreground/10">
              <span
                className="absolute inset-y-0 left-0 rounded-full bg-foreground/50 transition-[width] duration-700 ease-out"
                style={{ width: `${progress}%` }}
              />
            </span>
          </button>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      {/* The entrance holds its own transform, so the lean lives one level in. */}
      <div className="animate-[fade-up_0.9s_ease-out_0.3s_both] motion-reduce:animate-none">
        <div
          ref={box}
          data-stage-window
          data-view={frame.palette ? "palette" : frame.view}
          // Hidden from screen readers but not `inert`: a visitor can point at the app, and the
          // icons move as they do in it. Nothing in it can be tabbed to.
          aria-hidden
          // The iPad on its side is as tall as the stage's width makes it, which stays the
          // same while the tour plays.
          className="relative h-[720px] origin-top transform-[rotateX(var(--stage-tilt))_scale(var(--stage-scale))] select-none will-change-transform motion-reduce:transform-none sm:h-[760px] md:aspect-778/560 md:h-auto lg:aspect-auto lg:h-[860px]"
        >
          <div data-variant="desktop" className="hidden h-full lg:block">
            <Window {...shell("desktop")} touch={false} layout="desktop" />
          </div>
          <div data-variant="landscape" className="hidden h-full md:block lg:hidden">
            <Ipad kind="landscape">
              <Window {...shell("landscape")} touch beside layout="landscape" />
            </Ipad>
          </div>
          <div data-variant="tablet" className="hidden h-full sm:block md:hidden">
            <Ipad kind="tablet">
              <Window {...shell("tablet")} touch layout="tablet" />
            </Ipad>
          </div>
          <div data-variant="phone" className="h-full sm:hidden">
            <Device kind="phone">
              <Phone {...shell("phone")} />
            </Device>
          </div>
        </div>
      </div>
    </div>
  );
}

/// The lean: tilted back while the frame's top sits low in the screen, upright once it
/// is in the upper part. Set on the stage's wrapper, so the pause button can follow it.
function useLean(box: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // Reduced motion draws the frame upright, so the button lines up with it unscaled.
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      el.style.setProperty("--stage-tilt", "0deg");
      el.style.setProperty("--stage-scale", "1");
      return;
    }
    let frame = 0;
    const update = () => {
      frame = 0;
      const { top } = el.getBoundingClientRect();
      const h = window.innerHeight;
      const p = Math.min(1, Math.max(0, (h - top) / (h * 0.7)));
      el.style.setProperty("--stage-tilt", `${(1 - p) * TILT}deg`);
      el.style.setProperty("--stage-scale", `${1 - (1 - p) * SHRINK}`);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [box]);
}

/// A real device frame, scaled to fit the stage and centred in it, with the app on its
/// screen. The frame's own styles reset everything inside it, so the app does not go in
/// the frame: it lies over the frame's screen, cut to the screen's corners.
function Device({ kind, children }: { kind: DeviceKind; children: ReactNode }) {
  const d: DeviceSpec = DEVICES[kind];
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(d.fit);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      if (!el.clientWidth || !el.clientHeight) return;
      setScale(Math.min(el.clientWidth / d.width, el.clientHeight / d.height));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [d]);

  return (
    <div ref={box} className="relative size-full">
      <div
        className="absolute top-0 left-1/2 origin-top"
        style={{ width: d.width, height: d.height, transform: `translateX(-50%) scale(${scale})` }}
      >
        <div
          className={cn(
            "device",
            d.className,
            d.turned && "absolute top-1/2 left-1/2 -translate-1/2 -rotate-90",
          )}
        >
          <div className="device-frame">
            <div className="device-screen" />
          </div>
          <div className="device-stripe" />
          <div className="device-header" />
          <div className="device-sensors" />
          <div className="device-btns" />
          <div className="device-power" />
          <div className="device-home" />
        </div>
        <div
          className="absolute z-10 overflow-hidden bg-background"
          style={{
            left: d.screen.x,
            top: d.screen.y,
            width: d.screen.width,
            height: d.screen.height,
            borderRadius: d.screen.radius,
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

/// An iPad, upright or on its side, with the app drawn at the iPad's own size on its screen.
function Ipad({ kind, children }: { kind: "tablet" | "landscape"; children: ReactNode }) {
  const size = IPAD[kind];
  return (
    <Device kind={kind}>
      <div
        data-pointer-root
        className="relative origin-top-left"
        style={{
          width: size.width,
          height: size.height,
          transform: `scale(${DEVICES[kind].screen.width / size.width})`,
        }}
      >
        {children}
      </div>
    </Device>
  );
}
