import { render, type RenderOptions } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";

/// Renders a component with gestures on its own, inside the gesture root every screen of the
/// app has.
export function renderWithGestures(ui: ReactElement, options?: RenderOptions) {
  return render(ui, { wrapper: GestureHandlerRootView, ...options });
}
