import { type Piece, decodeEntities, inlineHtml, parseField, percentDecode } from "./html.ts";

/// The text of a field that holds nothing but text.
function text(html: string): string {
  const pieces = parseField(html);
  if (pieces.length === 0) return "";
  const [only] = pieces;
  if (pieces.length !== 1 || only?.kind !== "text") {
    throw new Error(`not just text: ${JSON.stringify(pieces)}`);
  }
  return only.text;
}

describe("reading a field", () => {
  it("keeps plain text and the styles Nookly has a word for", () => {
    expect(text("Capital of France")).toBe("Capital of France");
    expect(text("a <b>bold</b>, <i>italic</i> and <code>x</code> <s>gone</s>")).toBe(
      "a **bold**, *italic* and `x` ~~gone~~",
    );
    expect(text('<span style="color:red">red</span> <u>u</u>')).toBe("red u");
    expect(text("<b></b>nothing")).toBe("nothing");
  });

  it("takes lines from breaks and blocks, and decodes entities", () => {
    expect(text("one<br>two")).toBe("one\ntwo");
    expect(text("<div>one</div><div>two</div>")).toBe("one\ntwo");
    expect(text("<p>a</p><p>b</p>")).toBe("a\nb");
    expect(text("1 &lt; 2 &amp; 3&nbsp;&gt; 2 &#169; &#x41; &bogus;")).toBe(
      "1 < 2 & 3 > 2 © A &bogus;",
    );
    expect(text("a < b and c")).toBe("a < b and c");
    expect(text("<!-- hidden -->shown<style>p{}</style>")).toBe("shown");
    expect(text("  spaced \n  out  ")).toBe("spaced out");
  });

  it("turns Anki's math into Nookly's", () => {
    expect(text(String.raw`\(x^2\) and \[y\]`)).toBe("$x^2$ and $y$");
  });

  it("splits the text around pictures and sounds", () => {
    const pieces = parseField(
      "Name this<br><img src=\"cell.png\"><div>[sound:ding.mp3]then</div><img class=a src='b%20c.jpg' />",
    );
    expect(pieces).toEqual<Piece[]>([
      { kind: "text", text: "Name this" },
      { kind: "image", src: "cell.png" },
      { kind: "sound", src: "ding.mp3" },
      { kind: "text", text: "then" },
      { kind: "image", src: "b%20c.jpg" },
    ]);
    expect(percentDecode("b%20c.jpg")).toBe("b c.jpg");
    expect(percentDecode("100%")).toBe("100%");
    expect(percentDecode("%zz")).toBe("%zz");
    expect(percentDecode("café%20ü")).toBe("café ü");
    // Bytes that are not text stay as they were written.
    expect(percentDecode("%ff")).toBe("%ff");
  });

  it("turns lists into lists", () => {
    expect(
      parseField("Steps<ol><li>one</li><li><b>two</b></li></ol>after<ul><li>x</li></ul>"),
    ).toEqual<Piece[]>([
      { kind: "text", text: "Steps" },
      { kind: "numbered", items: ["one", "**two**"] },
      { kind: "text", text: "after" },
      { kind: "bullets", items: ["x"] },
    ]);
    // A list that is never closed keeps its items.
    expect(parseField("<ul><li>a<li>b")).toEqual<Piece[]>([{ kind: "bullets", items: ["a", "b"] }]);
  });

  it("finds nothing in an empty field", () => {
    for (const html of ["", "<br>", "<div><br></div>", "&nbsp;", "<b> </b>"]) {
      expect(parseField(html)).toEqual([]);
    }
  });

  it("decodes only entities it knows", () => {
    expect(decodeEntities("&amp;&lt;&gt;&quot;&apos;&#65;&#x42;&#xD800;&nope;&")).toBe(
      "&<>\"'AB&#xD800;&nope;&",
    );
  });
});

describe("writing a field", () => {
  it("turns markdown into the HTML Anki shows", () => {
    expect(inlineHtml("a **bold** *it* ~~no~~ `<x>` $a<b$ & [site](https://x.org)")).toBe(
      'a <b>bold</b> <i>it</i> <s>no</s> <code>&lt;x&gt;</code> \\(a&lt;b\\) &amp; <a href="https://x.org">site</a>',
    );
    expect(inlineHtml("one\ntwo")).toBe("one<br>two");
    expect(inlineHtml("[Page](mention:abc123)")).toBe("Page");
    expect(inlineHtml("<script>")).toBe("&lt;script&gt;");
    // Styles never reach into math or code.
    expect(inlineHtml("`**a**` $*b*$")).toBe("<code>**a**</code> \\(*b*\\)");
  });

  it("reads back what it wrote", () => {
    for (const markdown of [
      "plain",
      "a **bold** and *it*",
      "line one\nline two",
      "$x^2$ and `code`",
      "1 < 2 & 3 > 2",
    ]) {
      expect(text(inlineHtml(markdown))).toBe(markdown);
    }
  });
});
