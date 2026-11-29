import { describe, expect, it } from "vitest";
import { fileTextStatus } from "./file-text.ts";

describe("where a file's text is", () => {
  it("points out nothing for a file that is done", () => {
    expect(fileTextStatus("searchable").icon).toBeNull();
    expect(fileTextStatus("noText").icon).toBeNull();
  });

  it("weighs each state by what it asks of the person", () => {
    expect(fileTextStatus("waiting")).toMatchObject({ icon: "clock", tone: "muted" });
    expect(fileTextStatus("reading")).toMatchObject({ icon: "reading", tone: "muted" });
    expect(fileTextStatus("needsComputer", true)).toMatchObject({
      icon: "computer",
      tone: "muted",
    });
    expect(fileTextStatus("needsComputer", false)).toMatchObject({
      icon: "computerOff",
      tone: "caution",
    });
    expect(fileTextStatus("failed")).toMatchObject({ icon: "alert", tone: "warning" });
    expect(fileTextStatus("locked")).toMatchObject({
      label: "Needs a password",
      icon: "lock",
      tone: "caution",
    });
  });

  it("says what to do on a computer, with and without sync", () => {
    expect(fileTextStatus("needsComputer", true).label).toBe(
      "Open Nookly on your computer to make this file searchable.",
    );
    expect(fileTextStatus("needsComputer", false).label).toBe(
      "Turn on sync and open Nookly on your computer to make this file searchable.",
    );
  });
});
