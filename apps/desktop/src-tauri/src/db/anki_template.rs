//! Anki card templates: what a note's fields look like on the front and back of its card.
//!
//! A note type lays its fields out with a template (`{{Front}}`, `{{#Picture}}...{{/Picture}}`).
//! Rendering one gives the HTML Anki shows, which `anki_html` then reads. Only what decides
//! what is shown is understood: fields, sections that show when a field has something in it
//! (`{{#F}}`) or when it has not (`{{^F}}`), `{{FrontSide}}` and comments. Filters keep the
//! field they name (`{{text:F}}` shows `F`), except those that show nothing on their own: a
//! hint, which Anki hides, and a box to type the answer in.

use std::collections::HashMap;

enum Node {
    Text(String),
    /// A field, behind its filters.
    Field(Vec<String>),
    Section {
        field: String,
        inverted: bool,
        body: Vec<Node>,
    },
}

/// What Anki fills in itself and a note does not hold.
const SPECIAL: [&str; 6] = ["Tags", "Type", "Deck", "Subdeck", "Card", "CardFlag"];

fn parse(template: &str) -> Vec<Node> {
    // The sections being read: the nodes before each one, and what opens it.
    let mut open: Vec<(Vec<Node>, String, bool)> = Vec::new();
    let mut nodes: Vec<Node> = Vec::new();
    let mut rest = template;
    while !rest.is_empty() {
        let Some(start) = rest.find("{{") else {
            nodes.push(Node::Text(rest.to_string()));
            break;
        };
        let Some(len) = rest[start + 2..].find("}}") else {
            nodes.push(Node::Text(rest.to_string()));
            break;
        };
        if start > 0 {
            nodes.push(Node::Text(rest[..start].to_string()));
        }
        let tag = rest[start + 2..start + 2 + len].trim();
        rest = &rest[start + 2 + len + 2..];
        match tag.chars().next() {
            Some('!') | None => {}
            Some(mark @ ('#' | '^')) => {
                let before = std::mem::take(&mut nodes);
                open.push((before, tag[1..].trim().to_string(), mark == '^'));
            }
            Some('/') => {
                let name = tag[1..].trim();
                // A closing tag that matches nothing open is ignored.
                if open.iter().any(|(_, field, _)| field == name) {
                    // Sections left open inside this one close with it.
                    while let Some((mut before, field, inverted)) = open.pop() {
                        let body = std::mem::take(&mut nodes);
                        before.push(Node::Section {
                            field: field.clone(),
                            inverted,
                            body,
                        });
                        nodes = before;
                        if field == name {
                            break;
                        }
                    }
                }
            }
            _ => nodes.push(Node::Field(
                tag.split(':').map(|p| p.trim().to_string()).collect(),
            )),
        }
    }
    // Sections never closed hold what follows them to the end.
    while let Some((mut before, field, inverted)) = open.pop() {
        before.push(Node::Section {
            field,
            inverted,
            body: std::mem::take(&mut nodes),
        });
        nodes = before;
    }
    nodes
}

/// Whether a field shows nothing: only spaces and empty line breaks, as in Anki.
fn is_empty(value: &str) -> bool {
    let mut rest = value;
    loop {
        rest = rest.trim_start_matches(|c: char| c.is_whitespace() || c == '\u{200b}');
        let Some(tag) = rest.strip_prefix('<') else {
            return rest.is_empty();
        };
        let Some(end) = tag.find('>') else {
            return false;
        };
        let name = tag[..end]
            .trim_start_matches('/')
            .trim_end_matches('/')
            .trim()
            .to_ascii_lowercase();
        if name != "br" && name != "div" {
            return false;
        }
        rest = &tag[end + 1..];
    }
}

fn write(nodes: &[Node], fields: &HashMap<&str, &str>, front: &str, out: &mut String) {
    for node in nodes {
        match node {
            Node::Text(text) => out.push_str(text),
            Node::Field(parts) => {
                let Some((name, filters)) = parts.split_last() else {
                    continue;
                };
                if filters.iter().any(|f| f == "type" || f == "hint") {
                    continue;
                }
                if name == "FrontSide" {
                    out.push_str(front);
                } else if !SPECIAL.contains(&name.as_str()) {
                    out.push_str(fields.get(name.as_str()).copied().unwrap_or(""));
                }
            }
            Node::Section {
                field,
                inverted,
                body,
            } => {
                let empty = fields.get(field.as_str()).is_none_or(|v| is_empty(v));
                if empty == *inverted {
                    write(body, fields, front, out);
                }
            }
        }
    }
}

/// The HTML of `template` for a note whose fields are `fields` (name and value). `front` is
/// what `{{FrontSide}}` stands for.
pub fn render(template: &str, fields: &HashMap<&str, &str>, front: &str) -> String {
    let mut out = String::new();
    write(&parse(template), fields, front, &mut out);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fields<'a>(entries: &[(&'a str, &'a str)]) -> HashMap<&'a str, &'a str> {
        entries.iter().copied().collect()
    }

    #[test]
    fn fields_fill_in_and_sections_follow_whether_a_field_holds_anything() {
        let values = fields(&[("A", "one"), ("B", "<br> <div></div>"), ("C", "")]);
        assert_eq!(
            render("{{A}}|{{B}}|{{C}}|{{Missing}}", &values, ""),
            "one|<br> <div></div>||"
        );
        assert_eq!(
            render("{{#A}}has A{{/A}}{{^A}}no A{{/A}}", &values, ""),
            "has A"
        );
        // A field with only breaks and spaces shows nothing, as in Anki.
        assert_eq!(
            render("{{#B}}has B{{/B}}{{^B}}no B{{/B}}", &values, ""),
            "no B"
        );
        assert_eq!(
            render("{{#A}}{{#C}}x{{/C}}{{^C}}y{{/C}}{{/A}}", &values, ""),
            "y"
        );
    }

    #[test]
    fn front_side_filters_and_what_anki_hides() {
        let values = fields(&[("A", "one")]);
        assert_eq!(render("{{FrontSide}}!{{A}}", &values, "front"), "front!one");
        assert_eq!(
            render(
                "{{text:A}}{{hint:A}}{{type:A}}{{Tags}}{{! note }}",
                &values,
                ""
            ),
            "one"
        );
    }

    #[test]
    fn a_template_that_is_not_well_formed_is_still_read() {
        let values = fields(&[("A", "one")]);
        // A section never closed runs to the end, a closing tag with no opening one is ignored.
        assert_eq!(render("{{#A}}x{{A}}", &values, ""), "xone");
        assert_eq!(render("a{{/A}}b{{A", &values, ""), "ab{{A");
    }
}
