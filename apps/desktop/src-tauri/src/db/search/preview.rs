//! The text shown under a search result, matched terms wrapped in `\u{1}` / `\u{2}`
//! (`char(1)` / `char(2)` in SQL). Previews are costly, so they are read after
//! ranking, only for the hits the final list shows.

use super::{match_expression, match_terms, SearchHit};
use crate::error::AppResult;
use rusqlite::types::Value;
use rusqlite::{params_from_iter, Connection, OptionalExtension};
use std::collections::HashMap;

/// Where a hit's preview comes from.
pub(super) enum Preview {
    /// One block of a Note or Jot.
    Block(String),
    /// The Bookmark's or File's own text.
    Content,
}

/// Roughly how long one piece of a Bookmark's or File's text is, in bytes. SQLite's
/// `snippet` takes time squared in the number of matches (seconds for a text of a few
/// megabytes), so these texts are previewed piece by piece.
const PIECE_BYTES: usize = 4_000;

/// Most pieces searched in one go.
const MOST_PIECES_AT_ONCE: usize = 64;

/// Fills in the snippet of every hit that wants one. `wanted` is in the order of `hits`.
pub(super) fn load(
    conn: &Connection,
    query: &str,
    hits: &mut [SearchHit],
    wanted: &[Option<Preview>],
) -> AppResult<()> {
    let mut blocks: Vec<&str> = Vec::new();
    let mut contents: Vec<&str> = Vec::new();
    for (hit, preview) in hits.iter().zip(wanted) {
        match preview {
            Some(Preview::Block(id)) => blocks.push(id),
            Some(Preview::Content) => contents.push(&hit.entity_id),
            None => {}
        }
    }
    let blocks = block_snippets(conn, query, &blocks)?;
    let contents = content_snippets(conn, query, &contents)?;
    for (hit, preview) in hits.iter_mut().zip(wanted) {
        let found = match preview {
            Some(Preview::Block(id)) => blocks.get(id),
            Some(Preview::Content) => contents.get(&hit.entity_id),
            None => None,
        };
        if let Some(snippet) = found {
            hit.snippet = Some(snippet.clone());
        }
    }
    Ok(())
}

/// `?2, ?3, …` for the ids, and the values with the match expression first.
fn id_filter(match_query: String, ids: &[&str]) -> (String, Vec<Value>) {
    let marks: Vec<String> = (0..ids.len()).map(|i| format!("?{}", i + 2)).collect();
    let values = std::iter::once(match_query)
        .chain(ids.iter().map(|id| id.to_string()))
        .map(Value::Text)
        .collect();
    (marks.join(", "), values)
}

/// Snippets by block id.
fn block_snippets(
    conn: &Connection,
    query: &str,
    ids: &[&str],
) -> AppResult<HashMap<String, String>> {
    let Some(match_query) = match_expression(query, None).filter(|_| !ids.is_empty()) else {
        return Ok(HashMap::new());
    };
    let (marks, values) = id_filter(match_query, ids);
    let mut stmt = conn.prepare(&format!(
        "SELECT block_id, snippet(blocks_fts, 1, char(1), char(2), '…', 16)
         FROM blocks_fts WHERE blocks_fts MATCH ?1 AND block_id IN ({marks})"
    ))?;
    let found = stmt
        .query_map(params_from_iter(values), |row| {
            Ok((row.get(0)?, row.get(1)?))
        })?
        .collect::<Result<_, _>>()?;
    Ok(found)
}

/// Snippets of Bookmark and File texts by entity id.
fn content_snippets(
    conn: &Connection,
    query: &str,
    ids: &[&str],
) -> AppResult<HashMap<String, String>> {
    let mut found = HashMap::new();
    let Some(match_query) = match_expression(query, Some("content")).filter(|_| !ids.is_empty())
    else {
        return Ok(found);
    };
    let (marks, values) = id_filter(match_query, ids);
    let mut stmt = conn.prepare(&format!(
        "SELECT entity_id, content
         FROM search_index WHERE search_index MATCH ?1 AND entity_id IN ({marks})"
    ))?;
    // Any of the words will do for a piece: the whole text already matched all of them.
    let any_word = match_terms(query, None).join(" OR ");
    let pieces = Pieces::new()?;
    let mut rows = stmt.query(params_from_iter(values))?;
    while let Some(row) = rows.next()? {
        let text: String = row.get(1)?;
        if let Some(snippet) = pieces.snippet(&any_word, &text)? {
            found.insert(row.get(0)?, snippet);
        }
    }
    Ok(found)
}

/// A scratch index in memory, so a piece of a text is matched exactly the way the
/// search index matched it (same tokenizer, accents included).
struct Pieces(Connection);

impl Pieces {
    fn new() -> AppResult<Self> {
        let conn = Connection::open_in_memory()?;
        conn.execute_batch("CREATE VIRTUAL TABLE pieces USING fts5(content)")?;
        Ok(Self(conn))
    }

    /// The snippet from the first part of `text` that matches. Reads ever larger
    /// batches, as the match is usually near the start.
    fn snippet(&self, match_query: &str, text: &str) -> AppResult<Option<String>> {
        let mut rest = text;
        let mut at_once = 1;
        let mut number = 0;
        while !rest.is_empty() {
            // Never committed: dropping the transaction empties the table again.
            let batch = self.0.unchecked_transaction()?;
            let mut insert =
                batch.prepare_cached("INSERT INTO pieces (rowid, content) VALUES (?1, ?2)")?;
            let mut last = 0;
            for _ in 0..at_once {
                if rest.is_empty() {
                    break;
                }
                let (piece, after) = rest.split_at(piece_end(rest));
                rest = after;
                number += 1;
                last = number;
                insert.execute(rusqlite::params![number, piece])?;
            }
            let found: Option<(i64, String)> = batch
                .query_row(
                    "SELECT rowid, snippet(pieces, 0, char(1), char(2), '…', 16)
                     FROM pieces WHERE pieces MATCH ?1 ORDER BY rank LIMIT 1",
                    [match_query],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .optional()?;
            if let Some((piece, mut snippet)) = found {
                // The snippet only knows its piece: mark that the text goes on.
                if piece > 1 && !snippet.starts_with('…') {
                    snippet.insert(0, '…');
                }
                if (piece < last || !rest.is_empty()) && !snippet.ends_with('…') {
                    snippet.push('…');
                }
                return Ok(Some(snippet));
            }
            at_once = (at_once * 2).min(MOST_PIECES_AT_ONCE);
        }
        Ok(None)
    }
}

/// Where the first piece of `text` ends: after the last space within reach, so no
/// word is cut, or at the limit when there is none.
fn piece_end(text: &str) -> usize {
    if text.len() <= PIECE_BYTES {
        return text.len();
    }
    let mut limit = PIECE_BYTES;
    while !text.is_char_boundary(limit) {
        limit -= 1;
    }
    text[..limit]
        .char_indices()
        .rev()
        .find(|(_, c)| c.is_whitespace())
        .map_or(limit, |(at, c)| at + c.len_utf8())
}
