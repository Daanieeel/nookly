import { act, screen, waitFor } from "@testing-library/react";
import { useEffect, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CrashFallback, ErrorBoundary } from "#/components/error-boundary.tsx";
import { expectNoA11yViolations } from "#/test/axe.ts";
import { renderWithProviders } from "#/test/render.tsx";
import { type PdfDocumentProps, PdfViewer } from "./pdf-viewer.tsx";

/// How many more times the mocked pdf.js fails to open the file before it succeeds,
/// like an iCloud file that is not downloaded yet.
interface FirstPage {
  getViewport: () => { width: number; height: number };
}

interface Loads {
  failures: number;
  /// When set, opening the file succeeds but drawing it throws, like a viewer that breaks
  /// on the file it could not read a moment ago.
  crashesOnceReadable: boolean;
  /// When set, the first page's size arrives when this resolves, not at once.
  firstPage: Promise<FirstPage> | null;
  /// Sizes of single pages, by page number; any other page is 100 by 100.
  sizes: Record<number, { width: number; height: number }>;
  /// When set, the file opens only with this password, which pdf.js asks for.
  password: string | null;
}

const loads: Loads = {
  failures: 0,
  crashesOnceReadable: false,
  firstPage: null,
  sizes: {},
  password: null,
};

/// The document pdf.js hands the viewer once a file has loaded.
type PdfDocument = Parameters<PdfDocumentProps["onLoadSuccess"]>[0];

/// Stands in for react-pdf's loader: it opens the file or reports an error, nothing else.
function FakeDocument({
  onLoadSuccess,
  onLoadError,
  onPassword,
  loading,
  error,
  children,
}: PdfDocumentProps) {
  const [locked, setLocked] = useState(() => loads.password !== null);
  // Decided once per mount, like pdf.js does per load.
  const [failing] = useState(() => loads.failures > 0);
  if (!failing && loads.crashesOnceReadable) throw new Error("the viewer broke on the file");
  useEffect(() => {
    if (failing) {
      loads.failures -= 1;
      onLoadError(new Error("file not available"));
      return;
    }
    const open = () => {
      // SAFETY: the viewer only reads `numPages` and the first page's viewport.
      // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a stub of pdf.js's document proxy, cast through unknown
      onLoadSuccess({
        numPages: 2,
        getPage: (n: number) =>
          (n === 1 ? loads.firstPage : null) ??
          Promise.resolve({ getViewport: () => loads.sizes[n] ?? { width: 100, height: 100 } }),
      } as unknown as PdfDocument);
    };
    if (loads.password === null) return open();
    // 1 asks for the password, 2 says the last one was wrong, as pdf.js numbers them.
    const ask = (reason: number) =>
      onPassword?.((password) => {
        if (password !== loads.password) return ask(2);
        setLocked(false);
        open();
      }, reason);
    ask(1);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- one load per mount, like pdf.js
  }, []);
  if (failing) return error;
  return locked ? loading : <div>{children}</div>;
}

const viewer = (
  props: {
    src?: string;
    initialPage?: number;
    onInitialPageShown?: () => void;
    onUnlocked?: (password: string) => void;
  } = {},
) => <PdfViewer src="asset://a.pdf" name="a.pdf" documentComponent={FakeDocument} {...props} />;

beforeEach(() => {
  loads.failures = 0;
  loads.crashesOnceReadable = false;
  loads.firstPage = null;
  loads.sizes = {};
  loads.password = null;
  // jsdom has none; pages never count as near the viewport, which is all these tests need.
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

describe("PdfViewer frame", () => {
  it("has no border or corners of its own, the page around it frames it", async () => {
    const { container } = renderWithProviders(viewer());
    const root = container.firstElementChild;
    expect(root?.classList.contains("border")).toBe(false);
    expect(root?.classList.contains("rounded-md")).toBe(false);
  });
});

describe("a PDF with a password", () => {
  it("asks for it instead of loading for ever, with no toolbar to press", async () => {
    loads.password = "secret";
    renderWithProviders(viewer());
    expect(await screen.findByText("This file has a password")).toBeTruthy();
    expect(screen.queryByText(/Loading a\.pdf/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Zoom In" })).toBeNull();
    await expectNoA11yViolations();
  });

  it("says when the password is wrong, and opens with the right one", async () => {
    loads.password = "secret";
    const unlocked = vi.fn();
    const { user } = renderWithProviders(viewer({ onUnlocked: unlocked }));
    const field = await screen.findByLabelText("Password");

    await user.type(field, "guess{Enter}");
    expect(await screen.findByText("Wrong password")).toBeTruthy();
    expect(unlocked).not.toHaveBeenCalled();

    await user.clear(field);
    await user.type(field, "secret{Enter}");
    expect(await screen.findByText("/ 2")).toBeTruthy();
    expect(screen.queryByText("This file has a password")).toBeNull();
    expect(unlocked.mock.calls).toEqual([["secret"]]);
  });
});

describe("PdfViewer load errors", () => {
  it("shows the error with a Try Again button", async () => {
    loads.failures = 1;
    renderWithProviders(viewer());
    expect(await screen.findByText(/Couldn't load a\.pdf/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try Again" })).toBeTruthy();
  });

  it("loads the pages once the file is available and Try Again is clicked", async () => {
    loads.failures = 1;
    const { user } = renderWithProviders(viewer());
    await user.click(await screen.findByRole("button", { name: "Try Again" }));
    await waitFor(() => expect(screen.queryByText(/Couldn't load/)).toBeNull());
    expect(screen.getByText("/ 2")).toBeTruthy();
  });

  it("tries again by itself when the window regains focus", async () => {
    loads.failures = 1;
    renderWithProviders(viewer());
    await screen.findByText(/Couldn't load/);
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await waitFor(() => expect(screen.queryByText(/Couldn't load/)).toBeNull());
  });
});

function Bomb(): never {
  throw new Error("boom");
}

describe("ErrorBoundary", () => {
  it("shows the fallback for a crashed child and leaves its siblings mounted", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    renderWithProviders(
      <div>
        <p>sibling</p>
        <ErrorBoundary fallback={(reset) => <button onClick={reset}>Try Again</button>}>
          <Bomb />
        </ErrorBoundary>
      </div>,
    );
    expect(screen.getByText("sibling")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Try Again" })).toBeTruthy();
  });
});

describe("PdfViewer opening on a page", () => {
  it("goes to the requested page once the document has loaded, then hands the request back", async () => {
    const shown = vi.fn();
    renderWithProviders(viewer({ initialPage: 2, onInitialPageShown: shown }));
    await waitFor(() => expect(shown).toHaveBeenCalledTimes(1));
    expect(await screen.findByDisplayValue("2")).toBeTruthy();
  });

  it("waits for the document while it fails to load, and still goes there after a retry", async () => {
    loads.failures = 1;
    const shown = vi.fn();
    const { user } = renderWithProviders(viewer({ initialPage: 2, onInitialPageShown: shown }));
    await screen.findByRole("button", { name: "Try Again" });
    expect(shown).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Try Again" }));
    await waitFor(() => expect(shown).toHaveBeenCalledTimes(1));
  });

  it("stays on the first page without a request", async () => {
    const shown = vi.fn();
    renderWithProviders(viewer({ onInitialPageShown: shown }));
    await screen.findByText("/ 2");
    expect(shown).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("1")).toBeTruthy();
  });
});

describe("PdfViewer landing on the right page", () => {
  /// What the page's own scroll call was asked, for the page div it is called on.
  function scrolls() {
    const spy = vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>();
    Element.prototype.scrollIntoView = function scrollIntoView(arg) {
      if (this instanceof HTMLElement && this.dataset.page) spy(arg);
    };
    return spy;
  }

  it("does not scroll before the first page has been measured, so placeholder sizes cannot throw it off", async () => {
    const spy = scrolls();
    let measured: (page: FirstPage) => void = () => {};
    loads.firstPage = new Promise((resolve) => {
      measured = resolve;
    });
    const shown = vi.fn();
    renderWithProviders(viewer({ initialPage: 2, onInitialPageShown: shown }));
    await screen.findByText("/ 2");
    expect(spy).not.toHaveBeenCalled();
    expect(shown).not.toHaveBeenCalled();
    await act(async () => measured({ getViewport: () => ({ width: 100, height: 56 }) }));
    await waitFor(() => expect(shown).toHaveBeenCalledTimes(1));
    expect(spy).toHaveBeenCalled();
  });

  it("jumps at once rather than smoothly, which a layout change would catch mid flight", async () => {
    const spy = scrolls();
    const shown = vi.fn();
    renderWithProviders(viewer({ initialPage: 2, onInitialPageShown: shown }));
    await waitFor(() => expect(shown).toHaveBeenCalledTimes(1));
    expect(spy).toHaveBeenCalledWith({ block: "start" });
    expect(spy).not.toHaveBeenCalledWith(expect.objectContaining({ behavior: "smooth" }));
  });

  it("keeps the page in place while the layout settles, until the user scrolls", async () => {
    const spy = scrolls();
    const resized: Array<() => void> = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resized.push(callback);
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    const shown = vi.fn();
    const { container } = renderWithProviders(
      viewer({ initialPage: 2, onInitialPageShown: shown }),
    );
    await waitFor(() => expect(shown).toHaveBeenCalledTimes(1));
    const before = spy.mock.calls.length;
    // Pages measured above it change its height: the page is put back at the top.
    act(() => resized.forEach((callback) => callback()));
    expect(spy.mock.calls.length).toBeGreaterThan(before);

    // Once the user takes over, the viewer stops moving the page.
    const root = container.querySelector(".overflow-auto");
    if (!(root instanceof HTMLElement)) throw new Error("the scroll area is missing");
    act(() => {
      root.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
    });
    const settled = spy.mock.calls.length;
    act(() => resized.forEach((callback) => callback()));
    expect(spy.mock.calls.length).toBe(settled);
  });
});

/// Issue 81: a PDF in iCloud that is not downloaded fails to load. When the file becomes
/// readable again the app used to go blank. Whatever it was that threw, the window must
/// stay usable, and the file must come back without restarting the app.
describe("a file that was unreachable becomes readable again (issue 81)", () => {
  /// What the file view does: the viewer inside a boundary, with the rest of the app
  /// outside it.
  function FileView() {
    return (
      <div>
        <p>app shell</p>
        <ErrorBoundary fallback={(reset) => <CrashFallback reset={reset} what="this file" />}>
          {viewer()}
        </ErrorBoundary>
      </div>
    );
  }

  it("scenario 1: the viewer throws on the file, the app stays up and the file loads on Try Again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    loads.failures = 1;
    const { user } = renderWithProviders(<FileView />);
    await screen.findByText(/Couldn't load a\.pdf/);

    // The file comes back; the next load makes the viewer throw while it draws.
    loads.crashesOnceReadable = true;
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await screen.findByText(/Something went wrong showing this file/);
    // Not blank: everything outside the file is still there.
    expect(screen.getByText("app shell")).toBeTruthy();

    // Once what broke it is gone, Try Again brings the file back.
    loads.crashesOnceReadable = false;
    await user.click(screen.getByRole("button", { name: "Try Again" }));
    expect(await screen.findByText("/ 2")).toBeTruthy();
    expect(screen.getByText("app shell")).toBeTruthy();
  });

  /// A part of the page other than the viewer, which breaks when the file returns.
  function Properties() {
    const [available, setAvailable] = useState(false);
    useEffect(() => {
      const open = () => setAvailable(true);
      window.addEventListener("focus", open);
      return () => window.removeEventListener("focus", open);
    }, []);
    if (available && loads.crashesOnceReadable) throw new Error("the properties broke");
    return <p>properties</p>;
  }

  function Page() {
    const [view, setView] = useState(1);
    return (
      <div>
        <p>app shell</p>
        <button type="button" onClick={() => setView((n) => n + 1)}>
          Go elsewhere
        </button>
        <ErrorBoundary
          resetKeys={[view]}
          fallback={(reset) => <CrashFallback reset={reset} what="this view" />}
        >
          <Properties />
          {viewer()}
        </ErrorBoundary>
      </div>
    );
  }

  it("scenario 2: something else on the page throws, the app stays up and leaving the page recovers", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    loads.failures = 1;
    loads.crashesOnceReadable = true;
    const { user } = renderWithProviders(<Page />);
    await screen.findByText(/Couldn't load a\.pdf/);

    // The file comes back: the other part of the page throws, taking the viewer with it.
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await screen.findByText(/Something went wrong showing this view/);
    expect(screen.getByText("app shell")).toBeTruthy();
    expect(screen.queryByText("properties")).toBeNull();

    // The viewer cannot recover on its own here; going elsewhere and back does.
    loads.crashesOnceReadable = false;
    await user.click(screen.getByRole("button", { name: "Go elsewhere" }));
    expect(await screen.findByText("properties")).toBeTruthy();
    expect(await screen.findByText("/ 2")).toBeTruthy();
  });
});

describe("PdfViewer across tab switches", () => {
  it("comes back at the zoom it was left at", async () => {
    const first = renderWithProviders(viewer());
    await first.user.click(await screen.findByRole("button", { name: "Zoom In" }));
    const zoomed = screen.getByRole<HTMLInputElement>("textbox", { name: "Zoom Level" }).value;
    expect(zoomed).not.toBe("100");
    first.unmount();

    renderWithProviders(viewer());
    await screen.findByText("/ 2");
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Zoom Level" }).value).toBe(
      zoomed,
    );
  });
});

describe("PdfViewer zoom", () => {
  // The zoom of a file is remembered by its path: each test opens its own file.
  let file = 0;
  beforeEach(() => {
    file += 1;
  });
  const open = () => viewer({ src: `asset://zoom-${file}.pdf` });
  const zoomLevel = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Zoom Level" });

  it("zooms in by a share of the current zoom, not a fixed amount", async () => {
    const { user } = renderWithProviders(open());
    const zoomIn = await screen.findByRole("button", { name: "Zoom In" });
    await user.click(zoomIn);
    expect(zoomLevel().value).toBe("125");
    await user.click(zoomIn);
    expect(zoomLevel().value).toBe("156");
  });

  it("zooms out by the same share, so one step each way comes back", async () => {
    const { user } = renderWithProviders(open());
    await user.click(await screen.findByRole("button", { name: "Zoom In" }));
    await user.click(screen.getByRole("button", { name: "Zoom Out" }));
    expect(zoomLevel().value).toBe("100");
    await user.click(screen.getByRole("button", { name: "Zoom Out" }));
    expect(zoomLevel().value).toBe("80");
  });

  it("zooms with a trackpad pinch by a share of the current zoom", async () => {
    const { container } = renderWithProviders(open());
    await screen.findByText("/ 2");
    const root = container.querySelector(".overflow-auto");
    if (!(root instanceof HTMLElement)) throw new Error("the scroll area is missing");
    act(() => {
      root.dispatchEvent(
        new WheelEvent("wheel", { ctrlKey: true, deltaY: -20, bubbles: true, cancelable: true }),
      );
    });
    await waitFor(() => expect(Number(zoomLevel().value)).toBeGreaterThan(100));
    // A pinch of 20 is exp(0.2): 22 percent, not the 20 a fixed amount would give.
    expect(zoomLevel().value).toBe("122");
  });

  it("fits the page to the width of the viewer", async () => {
    // jsdom has no layout: the scroll area is 232px wide, 200px after its padding, and
    // the pages are 100px wide.
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(232);
    const { user } = renderWithProviders(open());
    await screen.findByText("/ 2");
    const fit = screen.getByRole("button", { name: "Fit Width" });
    await waitFor(() => expect(fit).toBeEnabled());
    await user.click(fit);
    expect(zoomLevel().value).toBe("200");
  });
});

describe("PdfViewer page sizes", () => {
  it("lays out every page at its own size before it has been drawn", async () => {
    loads.sizes = { 2: { width: 200, height: 300 } };
    const { container } = renderWithProviders(viewer());
    await screen.findByText("/ 2");
    // No page is near the viewport (see the stubbed observer), so none has been drawn.
    await waitFor(() => {
      const second = container.querySelector<HTMLElement>('[data-page="2"]');
      expect(second?.style.getPropertyValue("--page-width")).toBe("200");
      expect(second?.style.getPropertyValue("--page-height")).toBe("300");
    });
    const first = container.querySelector<HTMLElement>('[data-page="1"]');
    expect(first?.style.getPropertyValue("--page-width")).toBe("100");
  });
});
