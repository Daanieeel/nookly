import { readFileSync } from "node:fs";
import path from "node:path";

const modules = path.join(__dirname, "../../../node_modules");

/// The names an index file offers: its `get name()` entries.
function offered(file: string) {
  const source = readFileSync(path.join(modules, file), "utf8");
  return [...source.matchAll(/^ {2}get (\w+)\(\)/gm)].map((match) => match[1] ?? "");
}

describe("the styled react-native", () => {
  // In the app every `react-native` import lands in NativeWind's wrapper, in tests it does
  // not: a name the wrapper lacks works here and is `undefined` on the phone. Without
  // `AssetRegistry` no font loads, and the app never leaves its first spinner.
  it.each(["commonjs", "module"])("offers everything react-native does (%s)", (build) => {
    const real = offered("react-native/index.js");
    const styled = new Set(offered(`react-native-css/dist/${build}/components/index.cjs`));

    expect(real).toContain("AssetRegistry");
    expect(real.filter((name) => !styled.has(name))).toEqual([]);
  });
});
