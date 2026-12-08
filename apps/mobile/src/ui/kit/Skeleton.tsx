import { type ReactNode, useEffect } from "react";
import type { DimensionValue } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { SKELETON_PULSE } from "../motion.ts";
import { useSemantic } from "./scheme.ts";

/// A grey block that stands where something is still loading, fading in and out gently.
/// Still when the phone asks for less motion.
export function Skeleton({
  width,
  height,
  radius = 8,
  className,
}: {
  width?: DimensionValue;
  height?: DimensionValue;
  radius?: number;
  className?: string;
}) {
  const fill = useSemantic("fill");
  const pulse = useSharedValue(1);
  const still = useReducedMotion();
  useEffect(() => {
    pulse.value = still
      ? 1
      : withRepeat(
          withTiming(0.45, { duration: SKELETON_PULSE, easing: Easing.inOut(Easing.ease) }),
          -1,
          true,
        );
  }, [still, pulse]);
  const style = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return (
    <Animated.View
      className={className}
      style={[
        { width, height, borderRadius: radius, borderCurve: "continuous", backgroundColor: fill },
        style,
      ]}
    />
  );
}

/// What a screen shows while its list is read: placeholders in the shape of what will come,
/// announced to VoiceOver as one thing loading rather than as each block.
export function SkeletonGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Animated.View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      importantForAccessibility="yes"
    >
      {children}
    </Animated.View>
  );
}
