const path = require("node:path");

const shared = {
  moduleNameMapper: {
    "^expo-sqlite/kv-store$": path.join(__dirname, "src/test/kv-store.ts"),
    "^isomorphic-webcrypto/src/react-native$": path.join(__dirname, "src/shims/webcrypto.js"),
  },
  transformIgnorePatterns: [
    "node_modules/(?!((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@tabler/.*|react-native-svg|@nookly/.*|blobatar|@blobatar/.*|standard-navigation))",
  ],
};

/// The tests of the editor's web view code, which run in a browser like environment. React
/// Native's own test setup cannot load there.
const DOM_TESTS = "<rootDir>/src/**/*.dom.test.{ts,tsx}";

module.exports = {
  projects: [
    {
      ...shared,
      displayName: "native",
      preset: "jest-expo",
      // Reanimated runs its JavaScript version, on Worklets' own stand in, without native
      // code.
      resolver: "react-native-reanimated/jest/resolver",
      moduleNameMapper: {
        ...shared.moduleNameMapper,
        // Through a file of ours: the router's test setup requires the stand in by its own
        // path, which a mapping straight to it would turn into a module requiring itself.
        "^react-native-worklets$": path.join(__dirname, "src/test/worklets.js"),
        // The app's styles are Metro's to compile; a test that loads the root layout skips them.
        "\\.css$": path.join(__dirname, "src/test/styles.js"),
      },
      setupFiles: ["./jest.setup.ts"],
      setupFilesAfterEnv: ["./jest.after.ts"],
      testMatch: ["<rootDir>/src/**/*.test.{ts,tsx}"],
      testPathIgnorePatterns: ["/node_modules/", "\\.dom\\.test\\."],
    },
    {
      ...shared,
      displayName: "dom",
      testEnvironment: "jsdom",
      transform: { "^.+\\.[jt]sx?$": ["babel-jest", { presets: ["babel-preset-expo"] }] },
      testMatch: [DOM_TESTS],
    },
  ],
  // Reanimated's animation loop (driven by the calendar's swipe test) outlives a test and
  // keeps the process from ending on its own, though every test has passed.
  forceExit: true,
  // A screen test renders the whole app and drives it through several sheets: about a second
  // here, five or more on a CI runner, where Jest's 5 second default failed them at random.
  // The timeout is there to catch a hang, not to time the app.
  testTimeout: 30_000,
};
