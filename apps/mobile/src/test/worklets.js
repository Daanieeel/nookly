// Worklets' own stand in, so Reanimated (the sidebar's drawer) runs without native code.
// Named through a constant, so the type check leaves the package's source alone.
const STAND_IN = "react-native-worklets/src/mock";

module.exports = require(STAND_IN);
