//! PaddleOCR: the words in a picture, on Windows and Linux. The models are part of the
//! program (`build.rs`); nothing is fetched while it runs.

use super::{FailReason, Outcome};
use image::{DynamicImage, GrayImage, ImageDecoder, ImageError, ImageReader, RgbImage, RgbaImage};
use std::io::Cursor;
use std::path::Path;
use std::sync::{Mutex, OnceLock};
use tiff::decoder::{Decoder, DecodingResult};
use tiff::ColorType;
use xberg_paddle_ocr::PaddleOcrEngine;

macro_rules! model {
    ($name:literal) => {
        include_bytes!(concat!(env!("OUT_DIR"), "/ocr-models/", $name))
    };
}

/// Finds the lines of text.
const DETECTOR: &[u8] = model!("det.onnx");
/// Tells whether a line is upside down.
const TURNER: &[u8] = model!("cls.onnx");
/// Reads a line.
const RECOGNIZER: &[u8] = model!("rec.onnx");
/// The characters the recognizer knows.
const CHARACTERS: &[u8] = model!("dict.txt");

const THREADS: usize = 2;
/// The longest side a picture is searched for text at, in pixels. Larger loses small
/// print, smaller is faster.
const LONGEST_SIDE: u32 = 2560;
/// A white edge added around a picture, so text touching it is found.
const EDGE: u32 = 50;
const BOX_SCORE: f32 = 0.5;
const BOX_THRESHOLD: f32 = 0.3;
const BOX_GROWTH: f32 = 1.6;
/// A line read with less confidence than this is more likely noise than words.
const LEAST_CONFIDENCE: f32 = 0.5;
/// The most pages of one multi page picture (a scanned fax) that are read.
const MAX_FRAMES: usize = 500;

/// Loads the models, which the engine takes as files: written into a new folder of
/// this process's own, which goes again once they are in memory.
fn load() -> Result<PaddleOcrEngine, String> {
    let folder = std::env::temp_dir().join(format!("nookly-ocr-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir(&folder).map_err(|e| e.to_string())?;
    let loaded = load_from(&folder);
    if let Err(error) = std::fs::remove_dir_all(&folder) {
        tracing::warn!(%error, "could not remove the unpacked reading models");
    }
    loaded
}

fn load_from(folder: &Path) -> Result<PaddleOcrEngine, String> {
    let unpack = |name: &str, bytes: &[u8]| {
        let path = folder.join(name);
        std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
        path.into_os_string()
            .into_string()
            .map_err(|_| "the temporary folder has an unreadable name".to_string())
    };
    let mut engine = PaddleOcrEngine::new();
    engine
        .init_models_with_dict(
            &unpack("det.onnx", DETECTOR)?,
            &unpack("cls.onnx", TURNER)?,
            &unpack("rec.onnx", RECOGNIZER)?,
            &unpack("dict.txt", CHARACTERS)?,
            THREADS,
        )
        .map_err(|e| e.to_string())?;
    Ok(engine)
}

fn engine() -> Result<&'static Mutex<PaddleOcrEngine>, String> {
    static ENGINE: OnceLock<Result<Mutex<PaddleOcrEngine>, String>> = OnceLock::new();
    ENGINE
        .get_or_init(|| load().map(Mutex::new))
        .as_ref()
        .map_err(Clone::clone)
}

/// One piece of text and where it is on the picture.
struct Piece {
    top: u32,
    bottom: u32,
    left: u32,
    text: String,
}

/// The pieces as a person reads them: line by line from the top, each from the left.
fn reading_order(mut pieces: Vec<Piece>) -> String {
    pieces.sort_by_key(|p| (p.top, p.left));
    let mut lines: Vec<Vec<Piece>> = Vec::new();
    for piece in pieces {
        let middle = piece.top.midpoint(piece.bottom);
        match lines.last_mut() {
            Some(line) if line.iter().any(|p| (p.top..=p.bottom).contains(&middle)) => {
                line.push(piece);
            }
            _ => lines.push(vec![piece]),
        }
    }
    lines
        .into_iter()
        .map(|mut line| {
            line.sort_by_key(|p| p.left);
            let words: Vec<String> = line.into_iter().map(|p| p.text).collect();
            words.join(" ")
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn recognize(image: &RgbImage) -> Result<String, String> {
    let engine = engine()?.lock().map_err(|e| e.to_string())?;
    let found = engine
        .detect(
            image,
            EDGE,
            LONGEST_SIDE,
            BOX_SCORE,
            BOX_THRESHOLD,
            BOX_GROWTH,
            true,
            true,
        )
        .map_err(|e| e.to_string())?;
    let pieces = found
        .text_blocks
        .into_iter()
        .filter(|block| block.text_score >= LEAST_CONFIDENCE && !block.text.trim().is_empty())
        .map(|block| Piece {
            top: block
                .box_points
                .iter()
                .map(|p| p.y)
                .min()
                .unwrap_or_default(),
            bottom: block
                .box_points
                .iter()
                .map(|p| p.y)
                .max()
                .unwrap_or_default(),
            left: block
                .box_points
                .iter()
                .map(|p| p.x)
                .min()
                .unwrap_or_default(),
            text: block.text,
        })
        .collect();
    Ok(reading_order(pieces))
}

/// The picture on white paper: dark text on a clear background stays readable.
fn on_white(image: DynamicImage) -> RgbImage {
    if !image.color().has_alpha() {
        return image.into_rgb8();
    }
    let see_through = image.into_rgba8();
    RgbImage::from_fn(see_through.width(), see_through.height(), |x, y| {
        let [r, g, b, alpha] = see_through.get_pixel(x, y).0;
        let blend = |c: u8| {
            let (c, alpha) = (u16::from(c), u16::from(alpha));
            u8::try_from((c * alpha + 255 * (255 - alpha)) / 255).unwrap_or(u8::MAX)
        };
        image::Rgb([blend(r), blend(g), blend(b)])
    })
}

/// A picture, turned the way the camera held it.
fn decode(bytes: &[u8]) -> Result<RgbImage, ImageError> {
    let mut decoder = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()?
        .into_decoder()?;
    let orientation = decoder.orientation()?;
    let mut image = DynamicImage::from_decoder(decoder)?;
    image.apply_orientation(orientation);
    Ok(on_white(image))
}

/// The words in one encoded picture.
pub fn read_picture(bytes: &[u8]) -> Result<String, String> {
    recognize(&decode(bytes).map_err(|e| e.to_string())?)
}

/// One page of a TIFF, in the forms scanners and fax programs write.
fn tiff_page(decoder: &mut Decoder<Cursor<&[u8]>>) -> Option<RgbImage> {
    let (width, height) = decoder.dimensions().ok()?;
    let color = decoder.colortype().ok()?;
    let DecodingResult::U8(data) = decoder.read_image().ok()? else {
        return None;
    };
    match color {
        ColorType::Gray(1) => {
            // Eight pixels to a byte, every row starting on a new one.
            let row = (width as usize).div_ceil(8);
            if data.len() < row * height as usize {
                return None;
            }
            Some(RgbImage::from_fn(width, height, |x, y| {
                let byte = data[y as usize * row + x as usize / 8];
                let white = byte >> (7 - x % 8) & 1 == 1;
                image::Rgb([if white { u8::MAX } else { 0 }; 3])
            }))
        }
        ColorType::Gray(8) => GrayImage::from_raw(width, height, data)
            .map(|image| DynamicImage::ImageLuma8(image).into_rgb8()),
        ColorType::RGB(8) => RgbImage::from_raw(width, height, data),
        ColorType::RGBA(8) => RgbaImage::from_raw(width, height, data)
            .map(|image| on_white(DynamicImage::ImageRgba8(image))),
        _ => None,
    }
}

/// Every page of a TIFF that has several. `None` for any other picture.
fn read_pages(bytes: &[u8]) -> Option<Result<String, String>> {
    let mut decoder = Decoder::new(Cursor::new(bytes)).ok()?;
    if !decoder.more_images() {
        return None;
    }
    let mut pages = Vec::new();
    for number in 1..=MAX_FRAMES {
        let Some(page) = tiff_page(&mut decoder) else {
            return Some(Err(format!("page {number} cannot be opened")));
        };
        match recognize(&page) {
            Ok(text) => pages.push(text),
            Err(error) => return Some(Err(error)),
        }
        if !decoder.more_images() {
            break;
        }
        if let Err(error) = decoder.next_image() {
            return Some(Err(error.to_string()));
        }
    }
    Some(Ok(pages.join("\n\n")))
}

/// The words of a picture file. A format nothing here opens (an iPhone's HEIC, or
/// AVIF, both marked `ftyp`) is left to a Mac or an iPhone.
pub fn read_image_file(bytes: &[u8]) -> Outcome {
    if bytes.get(4..8) == Some(b"ftyp") {
        return Outcome::Unsupported;
    }
    let read = match read_pages(bytes) {
        Some(read) => read,
        None => match decode(bytes) {
            Ok(image) => recognize(&image),
            Err(_) => return Outcome::failed(FailReason::Damaged),
        },
    };
    match read {
        Ok(text) => Outcome::from_recognized(text),
        Err(error) => {
            tracing::warn!(error, "could not read a picture");
            Outcome::failed(FailReason::Damaged)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn piece(top: u32, left: u32, text: &str) -> Piece {
        Piece {
            top,
            bottom: top + 20,
            left,
            text: text.into(),
        }
    }

    #[test]
    fn pieces_are_read_line_by_line() {
        let pieces = vec![
            piece(50, 10, "second"),
            piece(12, 200, "line"),
            piece(10, 10, "first"),
            piece(54, 200, "one"),
        ];
        assert_eq!(reading_order(pieces), "first line\nsecond one");
    }
}
