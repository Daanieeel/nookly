import { isLegacyHeaderAppearanceEnabled } from "expo-router/build/react-navigation/native-stack/views/headerAppearance";
import RootLayout from "./app/_layout.tsx";

describe("the navigation bars", () => {
  // On iOS 26 Expo Router now makes a bar with no colour of its own see through, and the
  // page starts underneath it: whatever sits at the top of a page that doesn't scroll (a
  // find bar, a locked file's notice) hides behind the bar. Nookly's pages start below it.
  it("take their own room above the page", () => {
    expect(RootLayout).toBeDefined();
    expect(isLegacyHeaderAppearanceEnabled()).toBe(true);
  });
});
