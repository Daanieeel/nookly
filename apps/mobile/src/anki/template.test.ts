import { renderTemplate } from "./template.ts";

const fields = (entries: Record<string, string>) => new Map(Object.entries(entries));

describe("rendering an Anki template", () => {
  it("fills fields and shows sections by whether a field holds anything", () => {
    const values = fields({ A: "one", B: "<br> <div></div>", C: "" });
    expect(renderTemplate("{{A}}|{{B}}|{{C}}|{{Missing}}", values, "")).toBe(
      "one|<br> <div></div>||",
    );
    expect(renderTemplate("{{#A}}has A{{/A}}{{^A}}no A{{/A}}", values, "")).toBe("has A");
    // A field with only breaks and spaces shows nothing, as in Anki.
    expect(renderTemplate("{{#B}}has B{{/B}}{{^B}}no B{{/B}}", values, "")).toBe("no B");
    expect(renderTemplate("{{#A}}{{#C}}x{{/C}}{{^C}}y{{/C}}{{/A}}", values, "")).toBe("y");
  });

  it("stands in for FrontSide, keeps the field behind a filter and hides what Anki hides", () => {
    const values = fields({ A: "one" });
    expect(renderTemplate("{{FrontSide}}!{{A}}", values, "front")).toBe("front!one");
    expect(renderTemplate("{{text:A}}{{hint:A}}{{type:A}}{{Tags}}{{! note }}", values, "")).toBe(
      "one",
    );
  });

  it("copes with a template that is not well formed", () => {
    const values = fields({ A: "one" });
    // A section never closed runs to the end, a closing tag with no opening one is ignored.
    expect(renderTemplate("{{#A}}x{{A}}", values, "")).toBe("xone");
    expect(renderTemplate("a{{/A}}b{{A", values, "")).toBe("ab{{A");
  });
});
