import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), "public", path), "utf8");

describe("the file that ties the iPhone app to nookly.work", () => {
  it("names the app, so iOS can offer its saved sign in and codes", () => {
    expect(JSON.parse(read(".well-known/apple-app-site-association"))).toEqual({
      webcredentials: { apps: ["KZ4H5SVM83.app.nookly.mobile"] },
    });
  });

  it("is served as JSON, although its name has no extension", () => {
    expect(read("_headers")).toContain(
      "/.well-known/apple-app-site-association\n  Content-Type: application/json",
    );
  });
});
