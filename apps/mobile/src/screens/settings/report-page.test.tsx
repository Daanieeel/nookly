import { fireEvent } from "expo-router/testing-library";
import { Linking } from "react-native";
import { renderScreens, testData } from "../../test/render.tsx";
import { ReportPage } from "./ReportPage.tsx";

const render = () => renderScreens({ index: () => <ReportPage /> }, testData());

describe("the Report a Bug page", () => {
  it("says what is missing instead of opening GitHub with half a report", async () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    const screen = await render();
    await fireEvent.press(await screen.findByRole("button", { name: "Continue on GitHub" }));
    expect(await screen.findByText("Add a title")).toBeTruthy();
    expect(open).not.toHaveBeenCalled();
  });

  it("hands a finished bug to GitHub's bug form with the version and the system filled in", async () => {
    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    const screen = await render();
    await fireEvent.changeText(await screen.findByLabelText("Title"), "Crash on open");
    await fireEvent.changeText(screen.getByLabelText("What happened"), "It closes");
    await fireEvent.changeText(screen.getByLabelText("Steps to reproduce"), "Open the app");
    await fireEvent.press(screen.getByRole("button", { name: /^Was any of your data lost/ }));
    await fireEvent.press(await screen.findByRole("radio", { name: "No" }));
    await fireEvent.press(screen.getByRole("button", { name: "Continue on GitHub" }));
    const url = new URL(open.mock.calls.at(-1)?.[0] ?? "");
    expect(url.origin + url.pathname).toBe("https://github.com/Daanieeel/nookly/issues/new");
    expect(url.searchParams.get("template")).toBe("bug_report.yml");
    expect(url.searchParams.get("title")).toBe("Crash on open");
    expect(url.searchParams.get("data-affected")).toBe("No");
    expect(url.searchParams.get("os")).toBe("iOS");
    expect(url.searchParams.get("version")).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("asks the feature form's questions after switching to an idea", async () => {
    const screen = await render();
    await fireEvent.press(await screen.findByRole("radio", { name: "Idea" }));
    expect(screen.getByLabelText("Problem")).toBeTruthy();
    expect(screen.getByLabelText("Your idea")).toBeTruthy();
    expect(screen.queryByLabelText("Steps to reproduce")).toBeNull();
  });
});
