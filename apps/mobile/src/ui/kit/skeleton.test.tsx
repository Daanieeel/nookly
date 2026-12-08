import { render } from "@testing-library/react-native";
import { Text } from "react-native";
import { Skeleton, SkeletonGroup } from "./Skeleton.tsx";

describe("a loading placeholder", () => {
  it("is announced once, as the thing that is loading", () => {
    const screen = render(
      <SkeletonGroup label="Loading files">
        <Skeleton width={40} height={40} />
        <Skeleton height={14} />
      </SkeletonGroup>,
    );
    expect(screen.getByRole("progressbar", { name: "Loading files" })).toBeTruthy();
  });

  it("keeps what it is given to draw", () => {
    const screen = render(
      <SkeletonGroup label="Loading">
        <Skeleton width={40} height={20} radius={10} />
        <Text>after</Text>
      </SkeletonGroup>,
    );
    expect(screen.getByText("after")).toBeTruthy();
  });
});
