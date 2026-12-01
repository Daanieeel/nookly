import { createElement } from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { forgetDrafts, forgetPreferences } from "./src/data/preferences.ts";
import Storage from "./src/test/kv-store.ts";

// The phone's in memory key value store, emptied before each test.
beforeEach(() => {
  // No test reaches the network: a fetch fails as offline unless a test answers it, and a
  // test's own answer never leaks into the next.
  globalThis.fetch = jest.fn(() => Promise.reject(new TypeError("Network request failed")));
  Storage.clear();
  forgetPreferences();
  forgetDrafts();
});

// A check that finds a view it should not prints that view. Since React 19.3 that took the
// whole component tree along, seconds each time, and a `waitFor` around such a check ran
// into the test's timeout on a busy machine. A found view prints as what tells it apart.
let probe: ReactTestRenderer | undefined;
act(() => {
  probe = create(createElement("probe"));
});
Object.assign(Object.getPrototypeOf(probe!.root), {
  toJSON(this: ReactTestInstance) {
    const { type, props } = this;
    return { type, label: props.accessibilityLabel, testID: props.testID };
  },
});
act(() => probe!.unmount());
