import { type ReactNode, useEffect } from "react";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { SPIN_TURN } from "./motion.ts";

/// Turns what it holds, round and round, while something is being worked on. Still when
/// the phone asks for less motion.
export function Spinning({ children }: { children: ReactNode }) {
  const turn = useSharedValue(0);
  const still = useReducedMotion();
  useEffect(() => {
    turn.value = still
      ? 0
      : withRepeat(withTiming(360, { duration: SPIN_TURN, easing: Easing.linear }), -1);
  }, [still, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}
