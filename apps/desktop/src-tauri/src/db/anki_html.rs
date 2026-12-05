//! The text of an Anki field, in both directions.
//!
//! Anki stores a side of a card as HTML, Nookly as inline markdown (a side written as text) or
//! as blocks. Reading turns the HTML into `Piece`s: runs of text with `**bold**`, `*italic*`
//! and `$math$`, pictures, sounds and lists. Writing turns inline markdown back into the HTML
//! Anki shows. Neither direction keeps what Nookly has no word for (colours, fonts, tables):
//! the words stay, the styling goes.

use crate::db::page_json::strip_mentions;
use regex::Regex;
use std::sync::LazyLock;

/// One part of a side as it reads, in order.
#[derive(Debug, Clone, PartialEq)]
pub enum Piece {
    /// Inline markdown, lines joined with a newline.
    Text(String),
    /// A picture: what the `src` of the `<img>` says.
    Image(String),
    /// `[sound:name]`: the name of the audio or video file.
    Sound(String),
    Bullets(Vec<String>),
    Numbered(Vec<String>),
}

static TAG_SRC: LazyLock<Regex> = LazyLock::new(|| {
    crate::error::literal_regex(r#"(?is)\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))"#)
});
static SOUND: LazyLock<Regex> =
    LazyLock::new(|| crate::error::literal_regex(r"\[sound:([^\]]+)\]"));
static SOUND_MARK: LazyLock<Regex> =
    LazyLock::new(|| crate::error::literal_regex("\u{E000}([^\u{E001}]*)\u{E001}"));
static MATH_PAREN: LazyLock<Regex> =
    LazyLock::new(|| crate::error::literal_regex(r"(?s)\\\((.+?)\\\)"));
static MATH_BRACKET: LazyLock<Regex> =
    LazyLock::new(|| crate::error::literal_regex(r"(?s)\\\[(.+?)\\\]"));
static SPACES: LazyLock<Regex> = LazyLock::new(|| crate::error::literal_regex(r"[ \t\r\n\u{a0}]+"));

/// A side of an Anki card read from its HTML.
pub fn parse_field(html: &str) -> Vec<Piece> {
    let html = SOUND.replace_all(html, "\u{E000}$1\u{E001}");
    let mut walker = Walker::default();
    walker.walk(&html);
    walker.finish()
}

#[derive(Default)]
struct Walker {
    pieces: Vec<Piece>,
    /// Finished lines of the text being read.
    lines: Vec<String>,
    /// The line being read.
    line: String,
    /// The list being read: whether it is numbered, and its finished items.
    list: Option<(bool, Vec<String>)>,
    /// The styles open in the line being read, and where in it each one started.
    opens: Vec<(&'static str, usize)>,
}

fn is_block(tag: &str) -> bool {
    matches!(
        tag,
        "div"
            | "p"
            | "h1"
            | "h2"
            | "h3"
            | "h4"
            | "h5"
            | "h6"
            | "blockquote"
            | "pre"
            | "tr"
            | "table"
    )
}

impl Walker {
    fn walk(&mut self, html: &str) {
        let mut rest = html;
        while !rest.is_empty() {
            let Some(open) = rest.find('<') else {
                self.text(rest);
                return;
            };
            let after = &rest[open + 1..];
            let starts_tag = after
                .chars()
                .next()
                .is_some_and(|c| c.is_ascii_alphabetic() || c == '/' || c == '!');
            if !starts_tag {
                self.text(&rest[..=open]);
                rest = after;
                continue;
            }
            self.text(&rest[..open]);
            if let Some(comment) = after.strip_prefix("!--") {
                rest = comment.split_once("-->").map_or("", |(_, tail)| tail);
                continue;
            }
            let Some(close) = tag_end(after) else {
                // A "<" that never closes is text.
                self.text(&rest[open..]);
                return;
            };
            let tag = &after[..close];
            rest = &after[close + 1..];
            let name = tag
                .trim_start_matches('/')
                .split(|c: char| c.is_whitespace() || c == '/')
                .next()
                .unwrap_or("")
                .to_ascii_lowercase();
            if matches!(name.as_str(), "script" | "style") && !tag.starts_with('/') {
                let end = format!("</{name}");
                let lower = rest.to_ascii_lowercase();
                rest = match lower
                    .find(&end)
                    .and_then(|at| rest[at..].find('>').map(|c| at + c))
                {
                    Some(at) => &rest[at + 1..],
                    None => "",
                };
                continue;
            }
            self.tag(&name, tag.starts_with('/'), tag);
        }
    }

    fn tag(&mut self, name: &str, closing: bool, raw: &str) {
        match name {
            "br" => self.line.push('\n'),
            "b" | "strong" => self.style("b", "**", closing),
            "i" | "em" => self.style("i", "*", closing),
            "s" | "strike" | "del" => self.style("s", "~~", closing),
            "code" | "tt" => self.style("code", "`", closing),
            "img" if !closing => {
                if let Some(src) = TAG_SRC.captures(raw).and_then(|c| {
                    c.get(1)
                        .or_else(|| c.get(2))
                        .or_else(|| c.get(3))
                        .map(|m| m.as_str())
                }) {
                    self.end_line();
                    self.end_text();
                    self.pieces.push(Piece::Image(decode_entities(src)));
                }
            }
            "ul" | "ol" if !closing => {
                self.end_line();
                if self.list.is_none() {
                    self.end_text();
                    self.list = Some((name == "ol", Vec::new()));
                }
            }
            "ul" | "ol" => self.end_list(),
            "li" if self.list.is_some() => self.end_item(),
            n if is_block(n) => self.end_line(),
            _ => {}
        }
    }

    /// A style opens or closes. One that holds nothing but spaces leaves no marker behind, so
    /// `<b> </b>` is a space and not `** **`.
    fn style(&mut self, family: &'static str, marker: &str, closing: bool) {
        if !closing {
            self.opens.push((family, self.line.len()));
            self.line.push_str(marker);
            return;
        }
        // A closing tag with no opening one, or one the line broke since, is ignored.
        let Some(at) = self.opens.iter().rposition(|(f, _)| *f == family) else {
            return;
        };
        let (_, start) = self.opens.remove(at);
        let inner = start + marker.len();
        if self.line.is_char_boundary(inner) && inner <= self.line.len() {
            if self.line[inner..].trim().is_empty() {
                let spaces = self.line.split_off(inner);
                self.line.truncate(start);
                self.line.push_str(&spaces);
                return;
            }
            self.line.push_str(marker);
        }
    }

    fn text(&mut self, text: &str) {
        if text.is_empty() {
            return;
        }
        let decoded = decode_entities(text);
        self.line.push_str(&SPACES.replace_all(&decoded, " "));
    }

    /// The line read so far is finished. A sound in it splits the text around it.
    fn end_line(&mut self) {
        // Text inside a list belongs to its item, which `end_item` collects.
        if self.list.is_some() {
            return;
        }
        let line = std::mem::take(&mut self.line);
        self.opens.clear();
        let mut at = 0;
        for found in SOUND_MARK.captures_iter(&line) {
            let Some(whole) = found.get(0) else {
                continue;
            };
            self.push_line(&line[at..whole.start()]);
            self.end_text();
            self.pieces.push(Piece::Sound(found[1].trim().to_string()));
            at = whole.end();
        }
        self.push_line(&line[at..]);
    }

    fn push_line(&mut self, line: &str) {
        let line = tidy(line);
        if !line.is_empty() {
            self.lines.push(line);
        }
    }

    fn end_item(&mut self) {
        self.opens.clear();
        let item = tidy(&SOUND_MARK.replace_all(&std::mem::take(&mut self.line), ""));
        if let (Some((_, items)), false) = (self.list.as_mut(), item.is_empty()) {
            items.push(item);
        }
    }

    fn end_list(&mut self) {
        self.end_item();
        if let Some((numbered, items)) = self.list.take() {
            if !items.is_empty() {
                self.pieces.push(if numbered {
                    Piece::Numbered(items)
                } else {
                    Piece::Bullets(items)
                });
            }
        }
    }

    fn end_text(&mut self) {
        if !self.lines.is_empty() {
            let text = std::mem::take(&mut self.lines).join("\n");
            self.pieces.push(Piece::Text(text));
        }
    }

    fn finish(mut self) -> Vec<Piece> {
        if self.list.is_some() {
            self.end_list();
        }
        self.end_line();
        self.end_text();
        // `\( \)` is Anki's inline math and `\[ \]` its display math.
        for piece in &mut self.pieces {
            match piece {
                Piece::Text(text) => *text = math(text),
                Piece::Bullets(items) | Piece::Numbered(items) => {
                    items.iter_mut().for_each(|item| *item = math(item));
                }
                _ => {}
            }
        }
        self.pieces
    }
}

/// `\(x\)` and `\[x\]` as `$x$`.
fn math(text: &str) -> String {
    let inline = MATH_PAREN.replace_all(text, "$$$1$$");
    MATH_BRACKET.replace_all(&inline, "$$$1$$").into_owned()
}

/// The end of the tag that `after` (the text after its `<`) opens: a ">" outside quotes.
fn tag_end(after: &str) -> Option<usize> {
    let mut quote: Option<char> = None;
    for (at, c) in after.char_indices() {
        match (quote, c) {
            (None, '>') => return Some(at),
            (None, '"' | '\'') => quote = Some(c),
            (Some(q), c) if c == q => quote = None,
            _ => {}
        }
    }
    None
}

/// A line without the spaces around it, and without the markers of a style that holds nothing.
fn tidy(line: &str) -> String {
    let mut line = line.to_string();
    for empty in ["****", "~~~~", "``"] {
        line = line.replace(empty, "");
    }
    line.lines()
        .map(str::trim)
        .collect::<Vec<_>>()
        .join("\n")
        .trim()
        .to_string()
}

/// `&amp;` and the other entities a field holds, as the characters they stand for.
pub fn decode_entities(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(amp) = rest.find('&') {
        out.push_str(&rest[..amp]);
        rest = &rest[amp..];
        let decoded = rest.find(';').filter(|end| *end <= 10).and_then(|end| {
            let name = &rest[1..end];
            let ch = match name {
                "amp" => Some('&'),
                "lt" => Some('<'),
                "gt" => Some('>'),
                "quot" => Some('"'),
                "apos" => Some('\''),
                "nbsp" => Some(' '),
                _ => name.strip_prefix('#').and_then(|n| {
                    match n.strip_prefix(['x', 'X']) {
                        Some(hex) => u32::from_str_radix(hex, 16).ok(),
                        None => n.parse().ok(),
                    }
                    .and_then(char::from_u32)
                }),
            };
            ch.map(|c| (c, end))
        });
        match decoded {
            Some((c, end)) => {
                out.push(c);
                rest = &rest[end + 1..];
            }
            None => {
                out.push('&');
                rest = &rest[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

/// A picture's `src` as a file name of the package: the address decoded (`my%20pic.png`).
pub fn percent_decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut at = 0;
    while at < bytes.len() {
        let hex = (bytes[at] == b'%' && at + 2 < bytes.len())
            .then(|| text.get(at + 1..at + 3))
            .flatten()
            .and_then(|h| u8::from_str_radix(h, 16).ok());
        match hex {
            Some(byte) => {
                out.push(byte);
                at += 3;
            }
            None => {
                out.push(bytes[at]);
                at += 1;
            }
        }
    }
    String::from_utf8(out).unwrap_or_else(|_| text.to_string())
}

// --- markdown to HTML ----------------------------------------------------------------

static MATH_SPAN: LazyLock<Regex> = LazyLock::new(|| crate::error::literal_regex(r"\$([^$\n]+)\$"));
static CODE_SPAN: LazyLock<Regex> = LazyLock::new(|| crate::error::literal_regex(r"`([^`\n]+)`"));
static BOLD: LazyLock<Regex> = LazyLock::new(|| crate::error::literal_regex(r"\*\*(.+?)\*\*"));
static ITALIC: LazyLock<Regex> = LazyLock::new(|| crate::error::literal_regex(r"\*([^*\n]+)\*"));
static STRIKE: LazyLock<Regex> = LazyLock::new(|| crate::error::literal_regex(r"~~(.+?)~~"));
static LINK: LazyLock<Regex> =
    LazyLock::new(|| crate::error::literal_regex(r"\[([^\]]+)\]\((https?://[^)\s]+)\)"));
static HOLDER: LazyLock<Regex> =
    LazyLock::new(|| crate::error::literal_regex("\u{E002}(\\d+)\u{E003}"));

pub fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

/// Inline markdown as the HTML of an Anki field. Math is written the way Anki reads it
/// (`\(x\)`), mentions of other items become their name, a line break a `<br>`.
pub fn inline_html(markdown: &str) -> String {
    let text = strip_mentions(markdown);
    let mut held: Vec<String> = Vec::new();
    let mut hold = |html: String| {
        held.push(html);
        format!("\u{E002}{}\u{E003}", held.len() - 1)
    };
    // Math and code are set aside so the styles below never reach inside them.
    let text = MATH_SPAN
        .replace_all(&text, |c: &regex::Captures| {
            hold(format!("\\({}\\)", escape(&c[1])))
        })
        .into_owned();
    let text = CODE_SPAN
        .replace_all(&text, |c: &regex::Captures| {
            hold(format!("<code>{}</code>", escape(&c[1])))
        })
        .into_owned();
    let text = escape(&text);
    let text = BOLD.replace_all(&text, "<b>$1</b>");
    let text = ITALIC.replace_all(&text, "<i>$1</i>");
    let text = STRIKE.replace_all(&text, "<s>$1</s>");
    let text = LINK.replace_all(&text, "<a href=\"$2\">$1</a>");
    let text = text.replace('\n', "<br>");
    // The placeholders hold HTML that is final; put it back.
    HOLDER
        .replace_all(&text, |c: &regex::Captures| {
            c[1].parse::<usize>()
                .ok()
                .and_then(|n| held.get(n).cloned())
                .unwrap_or_default()
        })
        .into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(html: &str) -> String {
        match parse_field(html).as_slice() {
            [] => String::new(),
            [Piece::Text(t)] => t.clone(),
            other => panic!("not just text: {other:?}"),
        }
    }

    #[test]
    fn plain_text_and_the_styles_nookly_has_a_word_for() {
        assert_eq!(text("Capital of France"), "Capital of France");
        assert_eq!(
            text("a <b>bold</b>, <i>italic</i> and <code>x</code> <s>gone</s>"),
            "a **bold**, *italic* and `x` ~~gone~~"
        );
        assert_eq!(
            text("<span style=\"color:red\">red</span> <u>u</u>"),
            "red u"
        );
        assert_eq!(text("<b></b>nothing"), "nothing");
    }

    #[test]
    fn lines_come_from_breaks_and_blocks_and_entities_are_decoded() {
        assert_eq!(text("one<br>two"), "one\ntwo");
        assert_eq!(text("<div>one</div><div>two</div>"), "one\ntwo");
        assert_eq!(text("<p>a</p><p>b</p>"), "a\nb");
        assert_eq!(
            text("1 &lt; 2 &amp; 3&nbsp;&gt; 2 &#169; &#x41; &bogus;"),
            "1 < 2 & 3 > 2 © A &bogus;"
        );
        assert_eq!(text("a < b and c"), "a < b and c");
        assert_eq!(text("<!-- hidden -->shown<style>p{}</style>"), "shown");
        assert_eq!(text("  spaced \n  out  "), "spaced out");
    }

    #[test]
    fn anki_math_becomes_nookly_math() {
        assert_eq!(text(r"\(x^2\) and \[y\]"), "$x^2$ and $y$");
    }

    #[test]
    fn pictures_and_sounds_split_the_text_around_them() {
        let pieces = parse_field(
            "Name this<br><img src=\"cell.png\"><div>[sound:ding.mp3]then</div><img class=a src='b%20c.jpg' />",
        );
        assert_eq!(
            pieces,
            vec![
                Piece::Text("Name this".into()),
                Piece::Image("cell.png".into()),
                Piece::Sound("ding.mp3".into()),
                Piece::Text("then".into()),
                Piece::Image("b%20c.jpg".into()),
            ]
        );
        assert_eq!(percent_decode("b%20c.jpg"), "b c.jpg");
        assert_eq!(percent_decode("100%"), "100%");
        assert_eq!(percent_decode("%zz"), "%zz");
    }

    #[test]
    fn lists_become_lists() {
        assert_eq!(
            parse_field("Steps<ol><li>one</li><li><b>two</b></li></ol>after<ul><li>x</li></ul>"),
            vec![
                Piece::Text("Steps".into()),
                Piece::Numbered(vec!["one".into(), "**two**".into()]),
                Piece::Text("after".into()),
                Piece::Bullets(vec!["x".into()]),
            ]
        );
        // A list that is never closed keeps its items.
        assert_eq!(
            parse_field("<ul><li>a<li>b"),
            vec![Piece::Bullets(vec!["a".into(), "b".into()])]
        );
    }

    #[test]
    fn an_empty_field_has_no_pieces() {
        for html in ["", "<br>", "<div><br></div>", "&nbsp;", "<b> </b>"] {
            assert_eq!(parse_field(html), vec![], "{html:?}");
        }
    }

    #[test]
    fn markdown_becomes_the_html_anki_shows() {
        assert_eq!(
            inline_html("a **bold** *it* ~~no~~ `<x>` $a<b$ & [site](https://x.org)"),
            "a <b>bold</b> <i>it</i> <s>no</s> <code>&lt;x&gt;</code> \\(a&lt;b\\) &amp; <a href=\"https://x.org\">site</a>"
        );
        assert_eq!(inline_html("one\ntwo"), "one<br>two");
        assert_eq!(inline_html("[Page](mention:abc123)"), "Page");
        assert_eq!(inline_html("<script>"), "&lt;script&gt;");
        // Styles never reach into math or code.
        assert_eq!(inline_html("`**a**` $*b*$"), "<code>**a**</code> \\(*b*\\)");
    }

    #[test]
    fn what_anki_shows_comes_back_the_same() {
        for markdown in [
            "plain",
            "a **bold** and *it*",
            "line one\nline two",
            "$x^2$ and `code`",
            "1 < 2 & 3 > 2",
        ] {
            assert_eq!(text(&inline_html(markdown)), markdown, "{markdown}");
        }
    }
}
