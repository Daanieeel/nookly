import { render } from "@testing-library/react-native";
import { IconFile } from "./generated/glass-icons.tsx";

type Tree = ReturnType<ReturnType<typeof render>["toJSON"]>;

const filters = (node: Tree): number => JSON.stringify(node).match(/RNSVGFilter/g)?.length ?? 0;

// Each light effect is an SVG filter the phone draws on its main thread and waits for. A page
// of large icons made it freeze, and the system then ended the app for memory.
describe("glass icons on the phone", () => {
  it("draw without the filters of their light effects, whatever their size", () => {
    expect(filters(render(<IconFile size={44} />).toJSON())).toBe(0);
    expect(filters(render(<IconFile size={96} />).toJSON())).toBe(0);
  });

  it("can still be asked for them", () => {
    expect(filters(render(<IconFile size={44} effects />).toJSON())).toBeGreaterThan(0);
  });
});
