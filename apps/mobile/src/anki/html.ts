/// The text of an Anki field, in both directions (the desktop's `db/anki_html.rs`).
///
/// Anki stores a side of a card as HTML, Nookly as inline markdown (a side written as text) or
/// as blocks. Reading turns the HTML into `Piece`s: runs of text with `**bold**`, `*italic*`
/// and `$math$`, pictures, sounds and lists. Writing turns inline markdown back into the HTML
/// Anki shows. Neither direction keeps what Nookly has no word for (colours, fonts, tables):
/// the words stay, the styling goes.

import { stripMentions } from "@nookly/shared/data";

/// One part of a side as it reads, in order.
export type Piece =
  /// Inline markdown, lines joined with a newline.
  | { kind: "text"; text: string }
  /// A picture: what the `src` of the `<img>` says.
  | { kind: "image"; src: string }
  /// `[sound:name]`: the name of the audio or video file.
  | { kind: "sound"; src: string }
  | { kind: "bullets"; items: string[] }
  | { kind: "numbered"; items: string[] };

const TAG_SRC = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/is;
const SOUND = /\[sound:([^\]]+)\]/g;
const SOUND_MARK = /([^]*)/g;
const MATH_PAREN = /\\\((.+?)\\\)/gs;
const MATH_BRACKET = /\\\[(.+?)\\\]/gs;
const SPACES = /[ \t\r\n ]+/g;
const BLOCK_TAGS = new Set([
  "div",
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "blockquote",
  "pre",
  "tr",
  "table",
]);

/// A side of an Anki card read from its HTML.
export function parseField(html: string): Piece[] {
  const walker = new Walker();
  walker.walk(html.replace(SOUND, "$1"));
  return walker.finish();
}

class Walker {
  private pieces: Piece[] = [];
  /// Finished lines of the text being read.
  private lines: string[] = [];
  /// The line being read.
  private line = "";
  /// The list being read: whether it is numbered, and its finished items.
  private list: { numbered: boolean; items: string[] } | null = null;
  /// The styles open in the line being read, and where in it each one started.
  private opens: { family: string; at: number }[] = [];

  walk(html: string) {
    let rest = html;
    while (rest.length > 0) {
      const open = rest.indexOf("<");
      if (open < 0) {
        this.text(rest);
        return;
      }
      const after = rest.slice(open + 1);
      if (!/^[A-Za-z/!]/.test(after)) {
        this.text(rest.slice(0, open + 1));
        rest = after;
        continue;
      }
      this.text(rest.slice(0, open));
      if (after.startsWith("!--")) {
        const end = after.indexOf("-->", 3);
        rest = end < 0 ? "" : after.slice(end + 3);
        continue;
      }
      const close = tagEnd(after);
      if (close === null) {
        // A "<" that never closes is text.
        this.text(rest.slice(open));
        return;
      }
      const tag = after.slice(0, close);
      rest = after.slice(close + 1);
      const name = (tag.replace(/^\/+/, "").split(/[\s/]/)[0] ?? "").toLowerCase();
      if ((name === "script" || name === "style") && !tag.startsWith("/")) {
        const end = rest.toLowerCase().indexOf(`</${name}`);
        const gt = end < 0 ? -1 : rest.indexOf(">", end);
        rest = gt < 0 ? "" : rest.slice(gt + 1);
        continue;
      }
      this.tag(name, tag.startsWith("/"), tag);
    }
  }

  private tag(name: string, closing: boolean, raw: string) {
    switch (name) {
      case "br":
        this.line += "\n";
        return;
      case "b":
      case "strong":
        this.style("b", "**", closing);
        return;
      case "i":
      case "em":
        this.style("i", "*", closing);
        return;
      case "s":
      case "strike":
      case "del":
        this.style("s", "~~", closing);
        return;
      case "code":
      case "tt":
        this.style("code", "`", closing);
        return;
      case "img": {
        if (closing) return;
        const found = TAG_SRC.exec(raw);
        const src = found?.[1] ?? found?.[2] ?? found?.[3];
        if (src !== undefined) {
          this.endLine();
          this.endText();
          this.pieces.push({ kind: "image", src: decodeEntities(src) });
        }
        return;
      }
      case "ul":
      case "ol":
        if (closing) {
          this.endList();
          return;
        }
        this.endLine();
        if (!this.list) {
          this.endText();
          this.list = { numbered: name === "ol", items: [] };
        }
        return;
      case "li":
        if (this.list) this.endItem();
        return;
      default:
        if (BLOCK_TAGS.has(name)) this.endLine();
    }
  }

  /// A style opens or closes. One that holds nothing but spaces leaves no marker behind, so
  /// `<b> </b>` is a space and not `** **`.
  private style(family: string, marker: string, closing: boolean) {
    if (!closing) {
      this.opens.push({ family, at: this.line.length });
      this.line += marker;
      return;
    }
    // A closing tag with no opening one, or one the line broke since, is ignored.
    const index = this.opens.findLastIndex((o) => o.family === family);
    const start = this.opens[index]?.at;
    if (start === undefined) return;
    this.opens.splice(index, 1);
    const inner = start + marker.length;
    if (inner > this.line.length) return;
    const held = this.line.slice(inner);
    if (held.trim() === "") {
      this.line = this.line.slice(0, start) + held;
      return;
    }
    this.line += marker;
  }

  private text(text: string) {
    if (text === "") return;
    this.line += decodeEntities(text).replace(SPACES, " ");
  }

  /// The line read so far is finished. A sound in it splits the text around it.
  private endLine() {
    // Text inside a list belongs to its item, which `endItem` collects.
    if (this.list) return;
    const line = this.line;
    this.line = "";
    this.opens = [];
    let at = 0;
    for (const found of line.matchAll(SOUND_MARK)) {
      this.pushLine(line.slice(at, found.index));
      this.endText();
      this.pieces.push({ kind: "sound", src: (found[1] ?? "").trim() });
      at = found.index + found[0].length;
    }
    this.pushLine(line.slice(at));
  }

  private pushLine(line: string) {
    const tidied = tidy(line);
    if (tidied !== "") this.lines.push(tidied);
  }

  private endItem() {
    this.opens = [];
    const item = tidy(this.line.replace(SOUND_MARK, ""));
    this.line = "";
    if (this.list && item !== "") this.list.items.push(item);
  }

  private endList() {
    this.endItem();
    const list = this.list;
    this.list = null;
    if (list && list.items.length > 0) {
      this.pieces.push(
        list.numbered
          ? { kind: "numbered", items: list.items }
          : { kind: "bullets", items: list.items },
      );
    }
  }

  private endText() {
    if (this.lines.length === 0) return;
    this.pieces.push({ kind: "text", text: this.lines.join("\n") });
    this.lines = [];
  }

  finish(): Piece[] {
    if (this.list) this.endList();
    this.endLine();
    this.endText();
    // `\( \)` is Anki's inline math and `\[ \]` its display math.
    return this.pieces.map((piece): Piece => {
      switch (piece.kind) {
        case "text":
          return { kind: "text", text: math(piece.text) };
        case "bullets":
        case "numbered":
          return { kind: piece.kind, items: piece.items.map(math) };
        default:
          return piece;
      }
    });
  }
}

/// `\(x\)` and `\[x\]` as `$x$`.
const math = (text: string) => text.replace(MATH_PAREN, "$$$1$$").replace(MATH_BRACKET, "$$$1$$");

/// The end of the tag that `after` (the text after its `<`) opens: a ">" outside quotes.
function tagEnd(after: string): number | null {
  let quote: string | null = null;
  for (const [at, c] of [...after].entries()) {
    if (quote === null && c === ">") return at;
    if (quote === null && (c === '"' || c === "'")) quote = c;
    else if (quote === c) quote = null;
  }
  return null;
}

/// A line without the spaces around it, and without the markers of a style that holds nothing.
function tidy(line: string): string {
  let out = line;
  for (const empty of ["****", "~~~~", "``"]) out = out.replaceAll(empty, "");
  return out
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .trim();
}

const NAMED = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ["nbsp", " "],
]);

function entity(name: string): string | null {
  const named = NAMED.get(name);
  if (named !== undefined) return named;
  const number = /^#(?:[xX]([0-9a-fA-F]+)|([0-9]+))$/.exec(name);
  if (!number) return null;
  const code = number[1] !== undefined ? Number.parseInt(number[1], 16) : Number(number[2]);
  const surrogate = code >= 0xd800 && code <= 0xdfff;
  return code <= 0x10ffff && !surrogate ? String.fromCodePoint(code) : null;
}

/// `&amp;` and the other entities a field holds, as the characters they stand for.
export function decodeEntities(text: string): string {
  let out = "";
  let rest = text;
  for (let amp = rest.indexOf("&"); amp >= 0; amp = rest.indexOf("&")) {
    out += rest.slice(0, amp);
    rest = rest.slice(amp);
    const end = rest.indexOf(";");
    const decoded = end >= 0 && end <= 10 ? entity(rest.slice(1, end)) : null;
    if (decoded === null) {
      out += "&";
      rest = rest.slice(1);
    } else {
      out += decoded;
      rest = rest.slice(end + 1);
    }
  }
  return out + rest;
}

/// A picture's `src` as a file name of the package: the address decoded (`my%20pic.png`).
export function percentDecode(text: string): string {
  const bytes: number[] = [];
  const encoder = new TextEncoder();
  for (let at = 0; at < text.length;) {
    const hex = text[at] === "%" ? /^[0-9a-fA-F]{2}/.exec(text.slice(at + 1, at + 3)) : null;
    if (hex) {
      bytes.push(Number.parseInt(hex[0], 16));
      at += 3;
    } else {
      const char = String.fromCodePoint(text.codePointAt(at) ?? 0);
      bytes.push(...encoder.encode(char));
      at += char.length;
    }
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes));
  } catch {
    return text;
  }
}

// --- markdown to HTML ----------------------------------------------------------------

const MATH_SPAN = /\$([^$\n]+)\$/g;
const CODE_SPAN = /`([^`\n]+)`/g;
const BOLD = /\*\*(.+?)\*\*/g;
const ITALIC = /\*([^*\n]+)\*/g;
const STRIKE = /~~(.+?)~~/g;
const LINK = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
const HOLDER = /(\d+)/g;

export const escapeHtml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/// Inline markdown as the HTML of an Anki field. Math is written the way Anki reads it
/// (`\(x\)`), mentions of other items become their name, a line break a `<br>`.
export function inlineHtml(markdown: string): string {
  const held: string[] = [];
  const hold = (html: string) => {
    held.push(html);
    return `${held.length - 1}`;
  };
  // Math and code are set aside so the styles below never reach inside them.
  const aside = stripMentions(markdown)
    .replace(MATH_SPAN, (_, math: string) => hold(`\\(${escapeHtml(math)}\\)`))
    .replace(CODE_SPAN, (_, code: string) => hold(`<code>${escapeHtml(code)}</code>`));
  const styled = escapeHtml(aside)
    .replace(BOLD, "<b>$1</b>")
    .replace(ITALIC, "<i>$1</i>")
    .replace(STRIKE, "<s>$1</s>")
    .replace(LINK, '<a href="$2">$1</a>')
    .replaceAll("\n", "<br>");
  // The placeholders hold HTML that is final; put it back.
  return styled.replace(HOLDER, (_, n: string) => held[Number(n)] ?? "");
}
