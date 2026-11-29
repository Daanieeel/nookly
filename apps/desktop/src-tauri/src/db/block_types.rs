//! Custom block types beyond the standard set (paragraph, headings, lists, code,
//! quote, table, image, embed), registered the same way entity schemas are.
//!
//! Each `BlockTypeDef` is the one place a custom block is declared: its content
//! format, its `attrs`, how its content is validated and how it serializes to
//! markdown. The CLI (`describe`, `add-block`, `update-block`) and the markdown
//! export both read this registry, so a new custom block needs no code outside
//! its own definition and its editor node.
//!
//! Custom blocks export as mdxcn's framed ASCII (`ascii_frame`): plain markdown has
//! no native form for a timeline or a progress bar, and a fenced figure keeps the
//! export complete and readable anywhere.

use crate::db::ascii_frame::{col_width, fence, frame, pad_end, pad_start, wrap_text};
use crate::db::local_path;
use crate::db::notes::Block;
use crate::error::{AppError, AppResult};
use std::collections::{BTreeMap, HashMap};
use std::sync::OnceLock;

pub type BlockAttrs = BTreeMap<String, String>;

#[derive(Debug, Clone, Copy)]
pub enum AttrKind {
    Text,
    Enum(&'static [&'static str]),
    /// A whole number of at least `min`.
    Integer {
        min: i64,
    },
}

pub struct BlockAttrDef {
    pub name: &'static str,
    pub kind: AttrKind,
    pub description: &'static str,
}

/// The optional heading every framed block shares.
const TITLE_ATTR: BlockAttrDef = BlockAttrDef {
    name: "title",
    kind: AttrKind::Text,
    description: "Optional heading shown above the block, and as the frame title in markdown.",
};

pub struct BlockTypeDef {
    pub block_type: &'static str,
    /// The `content` string's format, shown by `describe`.
    pub content_format: &'static str,
    pub attrs: &'static [BlockAttrDef],
    /// Rejects content the editor could not display, with a message saying why.
    pub validate: fn(&str) -> Result<(), String>,
    pub to_markdown: fn(&Block) -> String,
}

inventory::collect!(BlockTypeDef);

fn registry() -> &'static HashMap<&'static str, &'static BlockTypeDef> {
    static REGISTRY: OnceLock<HashMap<&'static str, &'static BlockTypeDef>> = OnceLock::new();
    REGISTRY.get_or_init(|| {
        inventory::iter::<BlockTypeDef>()
            .map(|def| (def.block_type, def))
            .collect()
    })
}

pub fn lookup(block_type: &str) -> Option<&'static BlockTypeDef> {
    registry().get(block_type).copied()
}

/// Every custom block type, sorted by name for stable `describe` output.
pub fn all() -> Vec<&'static BlockTypeDef> {
    let mut defs: Vec<_> = registry().values().copied().collect();
    defs.sort_by_key(|def| def.block_type);
    defs
}

pub fn describe_attrs(def: &BlockTypeDef) -> serde_json::Value {
    describe_attr_defs(def.attrs)
}

pub fn describe_attr_defs(attrs: &[BlockAttrDef]) -> serde_json::Value {
    attrs
        .iter()
        .map(|attr| {
            let mut value =
                serde_json::json!({ "name": attr.name, "description": attr.description });
            match attr.kind {
                AttrKind::Text => value["kind"] = "text".into(),
                AttrKind::Enum(values) => {
                    value["kind"] = "enum".into();
                    value["values"] = serde_json::json!(values);
                }
                AttrKind::Integer { min } => {
                    value["kind"] = "integer".into();
                    value["min"] = min.into();
                }
            }
            value
        })
        .collect()
}

const TOGGLE_STATES: &[&str] = &["open", "closed"];

/// Headings are a standard block type, but one attr turns them into a toggle
/// heading that folds away the blocks under it.
const HEADING_ATTRS: &[BlockAttrDef] = &[BlockAttrDef {
    name: "toggle",
    kind: AttrKind::Enum(TOGGLE_STATES),
    description: "Makes the heading a toggle heading: 'closed' hides the blocks of its section, \
                  'open' shows them. The section ends at the paragraph whose toggleEnd names the \
                  heading, or without one at the next heading of the same or a higher level. Omit \
                  for a plain heading.",
}];

/// A paragraph takes one attr, which makes it the hidden end of a toggle heading's section.
const PARAGRAPH_ATTRS: &[BlockAttrDef] = &[BlockAttrDef {
    name: "toggleEnd",
    kind: AttrKind::Text,
    description: "The block id of a toggle heading: this paragraph, left empty, is where that \
                  heading's section ends. The editor adds it and never shows it.",
}];

const LIST_MARKERS: &[&str] = &["a.", "a)", "A.", "A)"];

/// A numbered list normally counts 1, 2, 3. This keeps one a writer typed as
/// `a.` or `a)` (either case) as letters, one that starts later in its count (`b)`, `12.`),
/// and where nested lists start.
const NUMBERED_LIST_ATTRS: &[BlockAttrDef] = &[
    BlockAttrDef {
        name: "marker",
        kind: AttrKind::Enum(LIST_MARKERS),
        description:
            "Counts the list in letters instead of numbers, with this first marker: 'a.', 'a)', \
                  'A.' or 'A)'. Omit for 1, 2, 3.",
    },
    BlockAttrDef {
        name: "start",
        kind: AttrKind::Integer { min: 1 },
        description: "The number the list starts counting at: 12 for 12, 13, 14, or 2 for b, c, d \
                  in a lettered list. Omit for 1 (or a).",
    },
    BlockAttrDef {
        name: "nestedStarts",
        kind: AttrKind::Text,
        description: "Where a nested numbered list does not start at 1: `line:start` pairs, \
                  comma separated, the line (from 0) being the nested list's first. A nested list \
                  counts in the style of its list. Example: `1:2` for a list nested at line 1 that \
                  starts at 2 (b).",
    },
];

/// A table keeps its leftmost columns in place while the rest scrolls sideways.
const TABLE_ATTRS: &[BlockAttrDef] = &[BlockAttrDef {
    name: "pinned",
    kind: AttrKind::Integer { min: 1 },
    description:
        "How many of the leftmost columns stay in place while a wide table scrolls sideways. \
                  Omit for none. Never all columns: at most one less than the table has, and 5.",
}];

/// The marker shown for item `index` (from 0) of a list written with `marker` (`None` counts in
/// numbers).
fn marker_for(marker: Option<&str>, index: usize) -> String {
    let Some(first) = marker.filter(|m| LIST_MARKERS.contains(m)) else {
        return format!("{}.", index + 1);
    };
    let base = if first.starts_with('A') { b'A' } else { b'a' };
    // Bijective base 26 (a..z, aa, ab, ...), the same count CSS `lower-alpha` shows.
    let mut n = index + 1;
    let mut letters = Vec::new();
    while n > 0 {
        n -= 1;
        letters.push(base + (n % 26) as u8);
        n /= 26;
    }
    letters.reverse();
    let delimiter = &first[1..];
    format!("{}{delimiter}", String::from_utf8_lossy(&letters))
}

/// The marker shown for item `index` (from 0) of a numbered list with `attrs`, counting from
/// the list's `start`.
#[cfg(test)]
pub fn numbered_marker(attrs: &BlockAttrs, index: usize) -> String {
    marker_for(
        attrs.get("marker").map(String::as_str),
        index + list_start(attrs) - 1,
    )
}

/// Where a numbered list starts counting, one when `attrs` say nothing sensible.
fn list_start(attrs: &BlockAttrs) -> usize {
    attrs
        .get("start")
        .and_then(|s| s.trim().parse::<usize>().ok())
        .filter(|n| *n >= 1)
        .unwrap_or(1)
}

/// `line:start` pairs of the `nestedStarts` attr, by line.
fn nested_starts(attrs: &BlockAttrs) -> std::collections::HashMap<usize, usize> {
    attrs
        .get("nestedStarts")
        .map(|saved| {
            saved
                .split(',')
                .filter_map(|pair| {
                    let (line, start) = pair.split_once(':')?;
                    let start = start.trim().parse::<usize>().ok().filter(|n| *n >= 1)?;
                    Some((line.trim().parse::<usize>().ok()?, start))
                })
                .collect()
        })
        .unwrap_or_default()
}

/// One line of a list block: how deep it is nested, the marker it shows and its text.
pub struct ListItem<'a> {
    pub depth: usize,
    pub marker: String,
    pub text: &'a str,
}

/// The lines of a list block with their nesting: each leading tab puts a line one level
/// under the line above it (never more than one level deeper, and never nested on the
/// first line). `bullet` is the marker of a bulleted list; `None` counts a numbered one,
/// starting over under each parent, in the style of the `marker` attr, from the list's `start` and,
/// for a nested list, from where `nestedStarts` says.
pub fn list_items<'a>(
    attrs: &BlockAttrs,
    lines: impl Iterator<Item = &'a str>,
    bullet: Option<&str>,
) -> Vec<ListItem<'a>> {
    let starts = nested_starts(attrs);
    let marker_style = attrs.get("marker").map(String::as_str);
    // Per level: how many items it has counted, and the count it started from.
    let mut counts: Vec<usize> = Vec::new();
    let mut from: Vec<usize> = Vec::new();
    let mut items = Vec::new();
    for (line_index, line) in lines.enumerate() {
        let text = line.trim_start_matches('\t');
        let wanted = line.len() - text.len();
        let depth = wanted.min(counts.len());
        counts.truncate(depth + 1);
        from.truncate(depth + 1);
        if counts.len() == depth {
            counts.push(0);
            // The top list starts where it says; a nested one where `nestedStarts` says.
            from.push(if depth == 0 {
                list_start(attrs)
            } else {
                starts.get(&line_index).copied().unwrap_or(1)
            });
        }
        counts[depth] += 1;
        let marker = match bullet {
            Some(bullet) => bullet.to_string(),
            None => marker_for(marker_style, counts[depth] - 1 + from[depth] - 1),
        };
        items.push(ListItem {
            depth,
            marker,
            text,
        });
    }
    items
}

/// Whether `block` is the hidden end of a toggle heading's section, which shows nowhere. One
/// somebody gave text is a paragraph like any other.
pub fn is_toggle_end(block: &Block) -> bool {
    block.block_type == "paragraph"
        && block.content.is_empty()
        && block.attrs.get("toggleEnd").is_some_and(|v| !v.is_empty())
}

/// The attrs `block_type` accepts: its own, or none.
pub fn declared_attrs(block_type: &str) -> &'static [BlockAttrDef] {
    match block_type {
        "heading1" | "heading2" | "heading3" | "heading4" | "heading5" | "heading6" => {
            HEADING_ATTRS
        }
        "paragraph" => PARAGRAPH_ATTRS,
        "numbered_list" => NUMBERED_LIST_ATTRS,
        "table" => TABLE_ATTRS,
        _ => lookup(block_type).map_or(&[], |def| def.attrs),
    }
}

/// Checks `patch` (the attrs a caller asked to set) against `block_type`'s
/// declared attrs. An empty value clears the attr, so it's always accepted.
pub fn validate_attrs(block_type: &str, patch: &BlockAttrs) -> AppResult<()> {
    let declared = declared_attrs(block_type);
    for (key, value) in patch {
        let Some(attr) = declared.iter().find(|a| a.name == key) else {
            let known: Vec<_> = declared.iter().map(|a| a.name).collect();
            return Err(AppError::InvalidInput(if known.is_empty() {
                format!("block type '{block_type}' takes no attrs, got '{key}'")
            } else {
                format!(
                    "block type '{block_type}' has no attr '{key}' (known: {})",
                    known.join(", ")
                )
            }));
        };
        if value.is_empty() {
            continue;
        }
        match attr.kind {
            AttrKind::Text => {}
            AttrKind::Enum(values) if !values.contains(&value.as_str()) => {
                return Err(AppError::InvalidInput(format!(
                    "attr '{key}' on '{block_type}' must be one of {}, got '{value}'",
                    values.join(", ")
                )));
            }
            AttrKind::Enum(_) => {}
            AttrKind::Integer { min } => {
                if !value.parse::<i64>().is_ok_and(|n| n >= min) {
                    return Err(AppError::InvalidInput(format!(
                        "attr '{key}' on '{block_type}' must be a whole number >= {min}, got '{value}'"
                    )));
                }
            }
        }
    }
    Ok(())
}

/// Merges `patch` into `attrs` (empty values remove the key), then drops every key
/// `block_type` doesn't declare, which is what's left over after a retype.
pub fn merge_attrs(block_type: &str, attrs: &mut BlockAttrs, patch: BlockAttrs) {
    for (key, value) in patch {
        if value.is_empty() {
            attrs.remove(&key);
        } else {
            attrs.insert(key, value);
        }
    }
    let declared = declared_attrs(block_type);
    attrs.retain(|key, _| declared.iter().any(|a| a.name == key));
}

pub fn validate_content(block_type: &str, content: &str) -> AppResult<()> {
    match lookup(block_type) {
        Some(def) => (def.validate)(content).map_err(|reason| {
            AppError::InvalidInput(format!("invalid '{block_type}' content: {reason}"))
        }),
        None => Ok(()),
    }
}

/// Inline markdown (`**bold**`, `*italic*`, `` `code` ``, links) as plain text for
/// a code fence, where markup would show literally. Mentions keep their title,
/// other links keep their url so the export loses nothing.
fn plain_inline(text: &str) -> String {
    static INLINE: OnceLock<regex::Regex> = OnceLock::new();
    let re = INLINE.get_or_init(|| {
        crate::error::literal_regex(
            r"\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`|\*([^*]+)\*",
        )
    });
    re.replace_all(text, |caps: &regex::Captures| {
        if let (Some(label), Some(href)) = (caps.get(1), caps.get(2)) {
            if href.as_str().starts_with("mention:") {
                label.as_str().to_string()
            } else {
                format!("{} ({})", label.as_str(), href.as_str())
            }
        } else {
            caps.iter()
                .skip(3)
                .flatten()
                .next()
                .map_or(String::new(), |m| m.as_str().to_string())
        }
    })
    .into_owned()
}

fn title_of(block: &Block) -> Option<&str> {
    block.attrs.get("title").map(String::as_str)
}

fn non_empty_lines(content: &str) -> impl Iterator<Item = &str> {
    content.lines().filter(|line| !line.trim().is_empty())
}

fn accept_anything(_: &str) -> Result<(), String> {
    Ok(())
}

// --- callout ---------------------------------------------------------------

const CALLOUT_VARIANTS: &[&str] = &["note", "tip", "warning", "danger", "ai"];

fn callout_to_markdown(block: &Block) -> String {
    let variant = block.attrs.get("variant").map_or("note", String::as_str);
    let glyph = match variant {
        "tip" => "+",
        "warning" => "!",
        "danger" => "×",
        "ai" => "*",
        _ => "i",
    };
    let wrapped: Vec<String> = block
        .content
        .lines()
        .flat_map(|line| wrap_text(&plain_inline(line), 56))
        .collect();
    let lines: Vec<String> = if wrapped.is_empty() {
        vec![glyph.to_string()]
    } else {
        wrapped
            .iter()
            .enumerate()
            .map(|(i, line)| {
                if i == 0 {
                    format!("{glyph}  {line}")
                } else {
                    format!("   {line}")
                }
            })
            .collect()
    };
    fence(&frame(Some(variant), &lines))
}

inventory::submit! {
    BlockTypeDef {
        block_type: "callout",
        content_format: "One paragraph of inline text (**bold**, *italic*, `code`, [text](url)), like a paragraph block.",
        attrs: &[BlockAttrDef {
            name: "variant",
            kind: AttrKind::Enum(CALLOUT_VARIANTS),
            description: "Tone and icon of the callout. Defaults to note. Use ai for a comment written by an AI, for example about what it changed.",
        }],
        validate: accept_anything,
        to_markdown: callout_to_markdown,
    }
}

// --- timeline --------------------------------------------------------------

const TIMELINE_STATES: &[&str] = &["done", "now", "next"];

struct TimelineEvent<'a> {
    date: &'a str,
    label: &'a str,
    state: &'a str,
}

fn parse_timeline(content: &str) -> Vec<TimelineEvent<'_>> {
    non_empty_lines(content)
        .map(|line| {
            let mut cells = line.split('\t');
            TimelineEvent {
                date: cells.next().unwrap_or("").trim(),
                label: cells.next().unwrap_or("").trim(),
                state: cells.next().unwrap_or("").trim(),
            }
        })
        .collect()
}

fn validate_timeline(content: &str) -> Result<(), String> {
    for (i, line) in non_empty_lines(content).enumerate() {
        let cells: Vec<&str> = line.split('\t').collect();
        if cells.len() > 3 {
            return Err(format!(
                "line {} has {} tab separated cells, expected date, label and an optional state",
                i + 1,
                cells.len()
            ));
        }
        let state = cells.get(2).map_or("", |s| s.trim());
        if !state.is_empty() && !TIMELINE_STATES.contains(&state) {
            return Err(format!(
                "line {} has state '{state}', expected one of {}",
                i + 1,
                TIMELINE_STATES.join(", ")
            ));
        }
    }
    Ok(())
}

fn timeline_to_markdown(block: &Block) -> String {
    let events = parse_timeline(&block.content);
    let dates = col_width(events.iter().map(|e| e.date));
    let mut lines = Vec::new();
    for (i, event) in events.iter().enumerate() {
        let mark = if event.state == "next" { "○" } else { "●" };
        lines.push(format!(
            "{mark}  {}  {}",
            pad_end(event.date, dates),
            plain_inline(event.label)
        ));
        if i + 1 < events.len() {
            lines.push("│".into());
        }
    }
    fence(&frame(title_of(block), &lines))
}

inventory::submit! {
    BlockTypeDef {
        block_type: "timeline",
        content_format: "One event per line: <date>\\t<label>[\\t<state>], cells separated by a literal tab. \
                         The date is free text (\"Mar 18\", \"Week 3\"). State is done, now or next and defaults to done.",
        attrs: &[TITLE_ATTR],
        validate: validate_timeline,
        to_markdown: timeline_to_markdown,
    }
}

// --- progress --------------------------------------------------------------

struct ProgressRow<'a> {
    label: &'a str,
    value: f64,
    goal: f64,
}

fn parse_progress_line(line: &str) -> Result<ProgressRow<'_>, String> {
    let cells: Vec<&str> = line.split('\t').collect();
    let [label, value, goal] = cells[..] else {
        return Err(format!(
            "expected <label>\\t<value>\\t<goal>, got {} tab separated cells",
            cells.len()
        ));
    };
    let number = |name: &str, text: &str| {
        text.trim()
            .parse::<f64>()
            .ok()
            .filter(|n| n.is_finite() && *n >= 0.0)
            .ok_or_else(|| format!("{name} '{}' is not a number >= 0", text.trim()))
    };
    let value = number("value", value)?;
    let goal = number("goal", goal)?;
    if goal == 0.0 {
        return Err("goal must be greater than 0".into());
    }
    Ok(ProgressRow {
        label: label.trim(),
        value,
        goal,
    })
}

fn validate_progress(content: &str) -> Result<(), String> {
    for (i, line) in non_empty_lines(content).enumerate() {
        parse_progress_line(line).map_err(|reason| format!("line {}: {reason}", i + 1))?;
    }
    Ok(())
}

/// Same shape as `Number.toLocaleString("en-US")` with at most one decimal.
fn format_number(n: f64) -> String {
    let rounded = (n * 10.0).round() / 10.0;
    let whole = rounded.trunc() as u64;
    let digits = whole.to_string();
    let mut grouped = String::new();
    for (i, digit) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i).is_multiple_of(3) {
            grouped.push(',');
        }
        grouped.push(digit);
    }
    let fraction = ((rounded - rounded.trunc()) * 10.0).round() as u64;
    if fraction == 0 {
        grouped
    } else {
        format!("{grouped}.{fraction}")
    }
}

/// mdxcn's bullet graph: a filled track with the goal marked by `|`.
fn progress_to_markdown(block: &Block) -> String {
    const TICKS: usize = 20;
    let rows: Vec<ProgressRow> = non_empty_lines(&block.content)
        .filter_map(|line| parse_progress_line(line).ok())
        .collect();
    let labels: Vec<String> = rows.iter().map(|r| plain_inline(r.label)).collect();
    let values: Vec<String> = rows
        .iter()
        .map(|r| format!("{} / {}", format_number(r.value), format_number(r.goal)))
        .collect();
    let label_width = col_width(labels.iter().map(String::as_str));
    let value_width = col_width(values.iter().map(String::as_str));
    let lines: Vec<String> = rows
        .iter()
        .enumerate()
        .map(|(i, row)| {
            let peak = row.value.max(row.goal).max(1.0);
            let ticks = TICKS as f64;
            let filled = ((row.value / peak) * ticks).round().min(ticks) as usize;
            let mark = ((row.goal / peak) * ticks).round().clamp(0.0, ticks - 1.0) as usize;
            let cells: String = (0..TICKS)
                .map(|cell| match cell {
                    c if c == mark => '|',
                    c if c < filled => '=',
                    _ => '-',
                })
                .collect();
            format!(
                "{}  [{cells}]  {}",
                pad_end(&labels[i], label_width),
                pad_start(&values[i], value_width)
            )
        })
        .collect();
    fence(&frame(title_of(block), &lines))
}

inventory::submit! {
    BlockTypeDef {
        block_type: "progress",
        content_format: "One tracked goal per line: <label>\\t<value>\\t<goal>, cells separated by a literal tab. \
                         Value and goal are numbers >= 0, goal greater than 0 (\"Chapters read\\t7\\t12\").",
        attrs: &[TITLE_ATTR],
        validate: validate_progress,
        to_markdown: progress_to_markdown,
    }
}

// --- tree ------------------------------------------------------------------

struct TreeNode {
    label: String,
    children: Vec<TreeNode>,
}

/// Two leading spaces per level. A line indented deeper than one level below its
/// parent is treated as a direct child, the same as the editor shows it.
fn parse_tree(content: &str) -> Vec<TreeNode> {
    fn insert(nodes: &mut Vec<TreeNode>, depth: usize, label: String) {
        match nodes.last_mut() {
            Some(last) if depth > 0 => insert(&mut last.children, depth - 1, label),
            _ => nodes.push(TreeNode {
                label,
                children: Vec::new(),
            }),
        }
    }
    let mut roots = Vec::new();
    for line in non_empty_lines(content) {
        let indent = line.chars().take_while(|c| *c == ' ').count();
        insert(&mut roots, indent / 2, line.trim().to_string());
    }
    roots
}

/// mdxcn's `flattenTree`: a single root draws without a branch glyph and its
/// children start at the left edge.
fn flatten_tree(nodes: &[TreeNode], prefix: &str, is_root: bool, out: &mut Vec<String>) {
    let single_root = is_root && nodes.len() == 1;
    for (i, node) in nodes.iter().enumerate() {
        let last = i + 1 == nodes.len();
        let (branch, child_prefix) = if single_root {
            (String::new(), String::new())
        } else {
            (
                format!("{prefix}{}", if last { "└─ " } else { "├─ " }),
                format!("{prefix}{}", if last { "   " } else { "│  " }),
            )
        };
        out.push(format!("{branch}{}", plain_inline(&node.label)));
        flatten_tree(&node.children, &child_prefix, false, out);
    }
}

fn tree_to_markdown(block: &Block) -> String {
    let mut lines = Vec::new();
    flatten_tree(&parse_tree(&block.content), "", true, &mut lines);
    fence(&frame(title_of(block), &lines))
}

inventory::submit! {
    BlockTypeDef {
        block_type: "tree",
        content_format: "One node per line, nested by two leading spaces per level (\"src\\n  main.rs\\n  db\\n    notes.rs\"). \
                         For folders, outlines and org charts.",
        attrs: &[TITLE_ATTR],
        validate: accept_anything,
        to_markdown: tree_to_markdown,
    }
}

// --- steps -----------------------------------------------------------------

fn validate_cells(content: &str, max: usize, shape: &str) -> Result<(), String> {
    for (i, line) in non_empty_lines(content).enumerate() {
        let cells = line.split('\t').count();
        if cells > max {
            return Err(format!(
                "line {} has {cells} tab separated cells, expected {shape}",
                i + 1
            ));
        }
    }
    Ok(())
}

fn validate_steps(content: &str) -> Result<(), String> {
    validate_cells(content, 2, "<step>[\\t<detail>]")
}

fn steps_to_markdown(block: &Block) -> String {
    let steps: Vec<(String, String)> = non_empty_lines(&block.content)
        .map(|line| {
            let (title, detail) = line.split_once('\t').unwrap_or((line, ""));
            (plain_inline(title.trim()), plain_inline(detail.trim()))
        })
        .collect();
    let mut lines = Vec::new();
    for (i, (title, detail)) in steps.iter().enumerate() {
        let head = wrap_text(title, 54);
        lines.push(format!(
            "{}  {}",
            i + 1,
            head.first().map_or("", String::as_str)
        ));
        lines.extend(head.iter().skip(1).map(|line| format!("   {line}")));
        lines.extend(
            wrap_text(detail, 54)
                .iter()
                .map(|line| format!("   {line}")),
        );
        if i + 1 < steps.len() {
            lines.push("│".into());
        }
    }
    fence(&frame(Some(title_of(block).unwrap_or("steps")), &lines))
}

inventory::submit! {
    BlockTypeDef {
        block_type: "steps",
        content_format: "One step per line: <step>[\\t<detail>], cells separated by a literal tab \
                         (\"Register\\tBefore Oct 1\\nPay the fee\"). For a procedure: install, apply, move.",
        attrs: &[
            TITLE_ATTR,
            BlockAttrDef {
                name: "current",
                kind: AttrKind::Integer { min: 1 },
                description: "Number of the step you're on, counting from 1. Steps before it show as done. Omit when nothing has started.",
            },
        ],
        validate: validate_steps,
        to_markdown: steps_to_markdown,
    }
}

// --- stats -----------------------------------------------------------------

const MAX_STATS: usize = 4;

fn validate_stats(content: &str) -> Result<(), String> {
    validate_cells(content, 3, "<value>\\t<label>[\\t<hint>]")?;
    let count = non_empty_lines(content).count();
    if count > MAX_STATS {
        return Err(format!(
            "{count} stats, at most {MAX_STATS} fit side by side"
        ));
    }
    Ok(())
}

/// mdxcn's stat row: values over labels (and hints), each column as wide as its
/// longest cell.
fn stats_to_markdown(block: &Block) -> String {
    let items: Vec<[String; 3]> = non_empty_lines(&block.content)
        .map(|line| {
            let mut cells = line.split('\t').map(|c| plain_inline(c.trim()));
            [
                cells.next().unwrap_or_default(),
                cells.next().unwrap_or_default(),
                cells.next().unwrap_or_default(),
            ]
        })
        .collect();
    let widths: Vec<usize> = items
        .iter()
        .map(|item| col_width(item.iter().map(String::as_str)))
        .collect();
    let row = |cell: usize| {
        items
            .iter()
            .zip(&widths)
            .map(|(item, width)| pad_end(&item[cell], *width))
            .collect::<Vec<_>>()
            .join("   ")
            .trim_end()
            .to_string()
    };
    let mut lines = vec![row(0), row(1)];
    if items.iter().any(|item| !item[2].is_empty()) {
        lines.push(row(2));
    }
    fence(&frame(title_of(block), &lines))
}

inventory::submit! {
    BlockTypeDef {
        block_type: "stats",
        content_format: "Two to four headline numbers, one per line: <value>\\t<label>[\\t<hint>], cells separated by \
                         a literal tab (\"3.7\\tGPA\\n90\\tCredits\\tof 180\"). The value is free text.",
        attrs: &[TITLE_ATTR],
        validate: validate_stats,
        to_markdown: stats_to_markdown,
    }
}

// --- details ---------------------------------------------------------------

fn validate_details(content: &str) -> Result<(), String> {
    validate_cells(content, 2, "<label>\\t<value>")
}

/// mdxcn's spec sheet: labels in one aligned column, values beside them.
fn details_to_markdown(block: &Block) -> String {
    let rows: Vec<(String, String)> = non_empty_lines(&block.content)
        .map(|line| {
            let (label, value) = line.split_once('\t').unwrap_or((line, ""));
            (plain_inline(label.trim()), plain_inline(value.trim()))
        })
        .collect();
    let labels = col_width(rows.iter().map(|(label, _)| label.as_str()));
    let lines: Vec<String> = rows
        .iter()
        .map(|(label, value)| {
            format!("{}  {value}", pad_end(label, labels))
                .trim_end()
                .to_string()
        })
        .collect();
    fence(&frame(title_of(block), &lines))
}

inventory::submit! {
    BlockTypeDef {
        block_type: "details",
        content_format: "Label and value pairs, one per line: <label>\\t<value>, separated by a literal tab \
                         (\"Room\\tB 204\\nOffice hours\\tTue 14:00\"). For facts at a glance: a course, a contact, a trip.",
        attrs: &[TITLE_ATTR],
        validate: validate_details,
        to_markdown: details_to_markdown,
    }
}

// --- checklist -------------------------------------------------------------

/// `[ ] ` or `[x] ` and the item text after it.
fn checklist_item(line: &str) -> Option<(bool, &str)> {
    let line = line.trim_start();
    if let Some(text) = line
        .strip_prefix("[ ] ")
        .or_else(|| line.strip_prefix("[ ]"))
    {
        Some((false, text))
    } else {
        line.strip_prefix("[x] ")
            .or_else(|| line.strip_prefix("[X] "))
            .or_else(|| line.strip_prefix("[x]"))
            .or_else(|| line.strip_prefix("[X]"))
            .map(|text| (true, text))
    }
}

fn validate_checklist(content: &str) -> Result<(), String> {
    for (i, line) in non_empty_lines(content).enumerate() {
        if checklist_item(line).is_none() {
            return Err(format!(
                "line {} must start with '[ ] ' (open) or '[x] ' (done), got '{}'",
                i + 1,
                line.trim()
            ));
        }
    }
    Ok(())
}

/// GitHub task list syntax, which every markdown renderer with checkboxes reads.
fn checklist_to_markdown(block: &Block) -> String {
    non_empty_lines(&block.content)
        .filter_map(checklist_item)
        .map(|(done, text)| format!("- [{}] {text}", if done { 'x' } else { ' ' }))
        .collect::<Vec<_>>()
        .join("\n")
}

inventory::submit! {
    BlockTypeDef {
        block_type: "checklist",
        content_format: "The WHOLE checklist in one block, one item per line, each starting with '[ ] ' (open) \
                         or '[x] ' (done): \"[x] Buy notebook\\n[ ] Print slides\". Item text is inline markdown.",
        attrs: &[],
        validate: validate_checklist,
        to_markdown: checklist_to_markdown,
    }
}

// --- toggle ----------------------------------------------------------------

/// The summary line, then the body paragraphs, all plain markdown inside an
/// HTML `<details>`, which GitHub and most renderers fold the same way.
fn toggle_to_markdown(block: &Block) -> String {
    let mut lines = block.content.lines();
    let summary = lines.next().unwrap_or("").trim();
    let body: Vec<&str> = lines.map(str::trim).filter(|l| !l.is_empty()).collect();
    let open = if block.attrs.get("toggle").map(String::as_str) == Some("open") {
        " open"
    } else {
        ""
    };
    let mut out = format!("<details{open}>\n<summary>{summary}</summary>\n");
    if !body.is_empty() {
        out.push('\n');
        out.push_str(&body.join("\n\n"));
        out.push('\n');
    }
    out.push_str("\n</details>");
    out
}

inventory::submit! {
    BlockTypeDef {
        block_type: "toggle",
        content_format: "First line is the always visible summary, every further line one paragraph of the \
                         folded body (\"What is a monad?\\nA monoid in the category of endofunctors.\"). Inline markdown.",
        attrs: &[BlockAttrDef {
            name: "toggle",
            kind: AttrKind::Enum(TOGGLE_STATES),
            description: "Whether the body shows. Defaults to closed.",
        }],
        validate: accept_anything,
        to_markdown: toggle_to_markdown,
    }
}

// --- equation, math --------------------------------------------------------

const SOURCE_VIEWS: &[&str] = &["source", "rendered"];

const VIEW_ATTR: BlockAttrDef = BlockAttrDef {
    name: "view",
    kind: AttrKind::Enum(SOURCE_VIEWS),
    description:
        "What the editor shows: the source code, or what it renders to. Defaults to source, \
         but the CLI's add-block defaults to rendered.",
};

/// A math block's lines as one display formula, rows of an `aligned` environment
/// unless the source opens an environment itself. Mirrors `mathBlockLatex` in
/// `src/features/notes/math.ts`.
fn math_block_latex(source: &str) -> String {
    if source.contains("\\begin{") {
        return source.trim().to_string();
    }
    let rows: Vec<&str> = source
        .lines()
        .map(|line| line.trim().trim_end_matches("\\\\").trim_end())
        .filter(|line| !line.is_empty())
        .collect();
    match rows.as_slice() {
        [] => String::new(),
        [row] => row.to_string(),
        _ => format!(
            "\\begin{{aligned}}\n{}\n\\end{{aligned}}",
            rows.join(" \\\\\n")
        ),
    }
}

/// `$$` display math, which GitHub, Obsidian and most static site tools render.
fn display_math(latex: &str) -> String {
    format!("$$\n{}\n$$", latex.trim())
}

inventory::submit! {
    BlockTypeDef {
        block_type: "equation",
        content_format: "One LaTeX formula, without surrounding $ or $$ (\"E = mc^2\"). Shown centered on its own line. \
                         KaTeX syntax, including \\ce{} for chemistry.",
        attrs: &[VIEW_ATTR],
        validate: accept_anything,
        to_markdown: |block| display_math(&block.content),
    }
}

inventory::submit! {
    BlockTypeDef {
        block_type: "math",
        content_format: "Several lines of LaTeX, one row each, aligned at & (\"a &= b + c\\n  &= d\"), for derivations \
                         and proofs. A source that opens its own \\begin{...} environment is used as is. KaTeX syntax.",
        attrs: &[VIEW_ATTR],
        validate: accept_anything,
        to_markdown: |block| display_math(&math_block_latex(&block.content)),
    }
}

// --- diagram ---------------------------------------------------------------

inventory::submit! {
    BlockTypeDef {
        block_type: "diagram",
        content_format: "Mermaid source (\"flowchart LR\\n  A --> B\"): flowchart, sequenceDiagram, classDiagram, \
                         stateDiagram, erDiagram, gantt, mindmap, timeline and the rest of Mermaid.",
        attrs: &[VIEW_ATTR],
        validate: accept_anything,
        // A mermaid fence, which GitHub, GitLab and Obsidian draw as the diagram.
        to_markdown: |block| format!("```mermaid\n{}\n```", block.content.trim_end()),
    }
}

// --- circuit ---------------------------------------------------------------

const CIRCUIT_VIEWS: &[&str] = &["source", "interactive", "rendered"];

const CIRCUIT_VIEW_ATTR: BlockAttrDef = BlockAttrDef {
    name: "view",
    kind: AttrKind::Enum(CIRCUIT_VIEWS),
    description: "What the editor shows: the code, the canvas to draw on by hand, or the circuit \
                  drawn from the code. Defaults to source, but the CLI's add-block defaults to rendered.",
};

const DRAWING_ATTR: BlockAttrDef = BlockAttrDef {
    name: "drawing",
    kind: AttrKind::Text,
    description:
        "The circuit drawn by hand on the interactive canvas, as JSON owned by the editor. \
                  Independent of the code. Leave it alone unless copying a block.",
};

inventory::submit! {
    BlockTypeDef {
        block_type: "circuit",
        content_format: "A logic circuit as boolean expressions, one per line (\"x = A & B\\nY = x | !C\"). \
                         \"name = expression\" labels an output with its name, a bare expression with its \
                         formula. Operators from loosest to tightest: | (OR), ^ (XOR), & (AND), ! (NOT), \
                         plus NAND, NOR and XNOR; the symbols ∨ ⊕ ∧ ¬ work too. A name never assigned is an \
                         input, a name no other line uses is an output, any other assigned name is a wire \
                         between gates. A chain of one operator is one gate with many inputs. A negated \
                         input is drawn as a bubble on the gate, other negations as NOT gates.",
        attrs: &[CIRCUIT_VIEW_ATTR, DRAWING_ATTR],
        validate: accept_anything,
        // The code in a fence: no markdown viewer draws gates, but the expressions stay readable.
        to_markdown: |block| format!("```circuit\n{}\n```", block.content.trim_end()),
    }
}

// --- plot ------------------------------------------------------------------

inventory::submit! {
    BlockTypeDef {
        block_type: "plot",
        content_format: "Functions, points and lines in a coordinate system, one per line \
                         (\"f(x) = x^2 - 2\\nA = (1, -1)\"). \"f(x) = ...\" or \"y = ...\" or a bare expression \
                         in x is a function, \"a = 3\" a constant the other lines can use, \"A = (2, f(2))\" \
                         a point, \"x = 4\" a vertical line. \"window: -5..5\" sets the window across, \
                         \"window: -5..5, -2..8\" up and down too; without it the plot shows -10 to 10 across \
                         at one scale for both axes. \
                         + - * / ^, brackets, 2x for 2 times x, pi, e, sqrt, abs, sin, cos, tan, asin, acos, \
                         atan, ln, log (base 10), exp, floor, ceil, round, min, max. # starts a comment.",
        attrs: &[VIEW_ATTR],
        validate: accept_anything,
        // The code in a fence: no markdown viewer draws it, but every line stays readable.
        to_markdown: |block| format!("```plot\n{}\n```", block.content.trim_end()),
    }
}

// --- mind map --------------------------------------------------------------

const LAYOUT_ATTR: BlockAttrDef = BlockAttrDef {
    name: "layout",
    kind: AttrKind::Text,
    description:
        "Where the user dragged nodes on the preview, as JSON owned by the editor: an id per \
         outline line and the offsets of the nodes that were moved. Independent of the outline, \
         which it never changes. It follows outline edits made here. Leave it alone unless \
         copying a block; clear it to bring back the automatic layout.",
};

inventory::submit! {
    BlockTypeDef {
        block_type: "mindmap",
        content_format: "A mind map as an indented list, one idea per line (\"Plan\\n  Read\\n    Chapter 1\\n  Write\"). \
                         The first line is the middle of the map and the lines indented under it are its \
                         branches; indent with two spaces or a tab, as deep as needed. A leading \"-\", \"*\" or \"+\" \
                         is ignored. Several lines that are not indented make separate maps, one below the \
                         other. The map is laid out from this text alone.",
        attrs: &[VIEW_ATTR, LAYOUT_ATTR],
        validate: accept_anything,
        // The outline in a fence: no markdown viewer draws the map, but every idea stays readable.
        to_markdown: |block| format!("```mindmap\n{}\n```", block.content.trim_end()),
    }
}

// --- entity card -----------------------------------------------------------

/// The one `[title](mention:<id>)` link a card is, or nothing yet.
fn validate_mention_link(content: &str) -> Result<(), String> {
    static LINK: OnceLock<regex::Regex> = OnceLock::new();
    let re =
        LINK.get_or_init(|| crate::error::literal_regex(r"^\[[^\]]*\]\(mention:[a-zA-Z0-9-]+\)$"));
    let content = content.trim();
    if content.is_empty() || re.is_match(content) {
        Ok(())
    } else {
        Err("expected one mention link, [Title](mention:<entity-id>)".into())
    }
}

inventory::submit! {
    BlockTypeDef {
        block_type: "entity_card",
        content_format: "One mention link to the entity the card shows: [Title](mention:<entity-id>). Any entity \
                         type, in any Space. It counts as a mention, so the entity lists this page under Mentioned in.",
        attrs: &[],
        validate: validate_mention_link,
        to_markdown: |block| block.content.trim().to_string(),
    }
}

// --- image, video, audio, file ---------------------------------------------

/// A media block's target: a File entity mention, a plain URL, or the full path of a file on
/// this computer.
fn validate_media(content: &str) -> Result<(), String> {
    let content = content.trim();
    if content.is_empty()
        || validate_mention_link(content).is_ok()
        || content.starts_with("http://")
        || content.starts_with("https://")
        || local_path::is_local_path(content)
    {
        Ok(())
    } else {
        Err(
            "expected the full path of a file on this computer (like /Users/you/file.pdf), \
             an http(s) URL, or a mention of a file entity, [name](mention:<file-id>)"
                .into(),
        )
    }
}

/// The label and link target of a media block: the mention's title and its
/// `mention:` target (turned into the file's own path on export), or the URL.
fn media_link(block: &Block) -> Option<(String, String)> {
    static LINK: OnceLock<regex::Regex> = OnceLock::new();
    let re = LINK
        .get_or_init(|| crate::error::literal_regex(r"^\[([^\]]*)\]\((mention:[a-zA-Z0-9-]+)\)$"));
    let content = block.content.trim();
    if content.is_empty() {
        return None;
    }
    let caption = block
        .attrs
        .get("caption")
        .map(|c| c.trim())
        .filter(|c| !c.is_empty());
    // Only a file opens on a page, and only an imported one (a mention) has pages.
    let page = (block.block_type == "file")
        .then(|| block.attrs.get("page"))
        .flatten()
        .and_then(|p| p.trim().parse::<u32>().ok())
        .filter(|p| *p >= 1);
    Some(match re.captures(content) {
        Some(caps) => (
            caption.unwrap_or(&caps[1]).to_string(),
            match page {
                Some(page) => format!("{}#p{page}", &caps[2]),
                None => caps[2].to_string(),
            },
        ),
        None => {
            let name = content
                .rsplit(['/', '\\'])
                .find(|s| !s.is_empty())
                .unwrap_or(content);
            // A file on this computer is a `file://` link in an export.
            let target = if local_path::is_local_path(content) {
                local_path::file_url(content).unwrap_or_else(|| content.to_string())
            } else {
                content.to_string()
            };
            (caption.unwrap_or(name).to_string(), target)
        }
    })
}

const CAPTION_ATTR: BlockAttrDef = BlockAttrDef {
    name: "caption",
    kind: AttrKind::Text,
    description: "Optional caption shown under the media, and its text in markdown.",
};

const PAGE_ATTR: BlockAttrDef = BlockAttrDef {
    name: "page",
    kind: AttrKind::Integer { min: 1 },
    description: "Page of the file to open it on, for a PDF or other file shown page by page.",
};

const PAGE_TO_ATTR: BlockAttrDef = BlockAttrDef {
    name: "pageTo",
    kind: AttrKind::Integer { min: 1 },
    description: "Last page of the interval the block is about, after `page`. Only shown to the reader; the file still opens on `page`.",
};

const MEDIA_FORMAT: &str = "A mention of a File entity, [photo.png](mention:<file-id>), for a file imported into \
                            Nookly (`file` create), a plain http(s) URL, or the full path of a file on this computer, \
                            like /Users/you/Downloads/handout.pdf (Nookly only reads it; the path is kept as written \
                            when the file is not there). Mentioning the file lists this page under its Mentioned in.";

inventory::submit! {
    BlockTypeDef {
        block_type: "image",
        content_format: MEDIA_FORMAT,
        attrs: &[CAPTION_ATTR],
        validate: validate_media,
        to_markdown: |block| media_link(block).map_or(String::new(), |(label, target)| format!("![{label}]({target})")),
    }
}

inventory::submit! {
    BlockTypeDef {
        block_type: "video",
        content_format: MEDIA_FORMAT,
        attrs: &[CAPTION_ATTR],
        validate: validate_media,
        to_markdown: |block| media_link(block).map_or(String::new(), |(label, target)| format!("[{label}]({target})")),
    }
}

inventory::submit! {
    BlockTypeDef {
        block_type: "audio",
        content_format: MEDIA_FORMAT,
        attrs: &[CAPTION_ATTR],
        validate: validate_media,
        to_markdown: |block| media_link(block).map_or(String::new(), |(label, target)| format!("[{label}]({target})")),
    }
}

inventory::submit! {
    BlockTypeDef {
        block_type: "file",
        content_format: MEDIA_FORMAT,
        attrs: &[CAPTION_ATTR, PAGE_ATTR, PAGE_TO_ATTR],
        validate: validate_media,
        to_markdown: |block| media_link(block).map_or(String::new(), |(label, target)| format!("[{label}]({target})")),
    }
}

// --- bookmark, embed -------------------------------------------------------

fn validate_url(content: &str) -> Result<(), String> {
    let content = content.trim();
    if content.is_empty() || content.starts_with("http://") || content.starts_with("https://") {
        Ok(())
    } else {
        Err("expected an http(s) URL".into())
    }
}

inventory::submit! {
    BlockTypeDef {
        block_type: "bookmark",
        content_format: "One mention link to a Bookmark entity, [Title](mention:<bookmark-id>) (`bookmark` create \
                         takes the URL). Shown as a preview card with title, description and image.",
        attrs: &[],
        validate: validate_mention_link,
        // The page export turns the mention into the bookmark's URL.
        to_markdown: |block| block.content.trim().to_string(),
    }
}

inventory::submit! {
    BlockTypeDef {
        block_type: "embed",
        content_format: "One http(s) URL shown inline: YouTube, Vimeo, Loom, Figma, Google Maps, Spotify and CodePen \
                         links play or display in place, anything else shows as a link.",
        attrs: &[],
        validate: validate_url,
        to_markdown: |block| {
            let url = block.content.trim();
            if url.is_empty() {
                String::new()
            } else {
                format!("[{url}]({url})")
            }
        },
    }
}

// --- divider ---------------------------------------------------------------

fn validate_empty(content: &str) -> Result<(), String> {
    if content.trim().is_empty() {
        Ok(())
    } else {
        Err("a divider has no content, pass --content ''".into())
    }
}

inventory::submit! {
    BlockTypeDef {
        block_type: "divider",
        content_format: "Always empty (--content ''). A horizontal rule between sections.",
        attrs: &[],
        validate: validate_empty,
        to_markdown: |_| "---".into(),
    }
}

#[cfg(test)]
mod tests;
