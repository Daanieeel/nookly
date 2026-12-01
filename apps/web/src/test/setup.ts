import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import process from "node:process";
import { afterEach } from "vitest";

// `findBy` and `waitFor` give up after a second, which a shared CI runner can need for things
// that work.
if (process.env.CI) configure({ asyncUtilTimeout: 5_000 });

// jsdom lacks the layout APIs Radix calls; they do nothing here.
class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= NoopResizeObserver;
Element.prototype.scrollIntoView ??= () => {};
Element.prototype.hasPointerCapture ??= () => false;

afterEach(() => cleanup());
