//! Apple Vision: the words in a picture.

use objc2::rc::{autoreleasepool, Retained};
use objc2::AnyThread;
use objc2_core_foundation::{CFData, CFDictionary, CFNumber, CFRetained, CFString, CFType};
use objc2_foundation::{NSArray, NSData, NSDictionary, NSLocale, NSString};
use objc2_image_io::{kCGImagePropertyOrientation, CGImagePropertyOrientation, CGImageSource};
use objc2_vision::{
    VNImageRequestHandler, VNRecognizeTextRequest, VNRequest, VNRequestTextRecognitionLevel,
};

/// The most pages of one multi page picture (a scanned fax) that are read.
const MAX_FRAMES: usize = 500;

/// Always offered to the recognizer, after the languages the person set on the Mac.
const BASE_LANGUAGES: [&str; 2] = ["en-US", "de-DE"];

/// The person's languages that Vision can read, best first.
fn languages(request: &VNRecognizeTextRequest) -> Vec<Retained<NSString>> {
    let Ok(supported) = (unsafe { request.supportedRecognitionLanguagesAndReturnError() }) else {
        return Vec::new();
    };
    let supported: Vec<String> = supported.iter().map(|s| s.to_string()).collect();
    let mut chosen: Vec<&String> = Vec::new();
    let preferred = NSLocale::preferredLanguages();
    for wanted in preferred
        .iter()
        .map(|s| s.to_string())
        .chain(BASE_LANGUAGES.map(String::from))
    {
        let primary = wanted.split('-').next().unwrap_or_default();
        let found = supported.iter().find(|s| **s == wanted).or_else(|| {
            supported
                .iter()
                .find(|s| s.split('-').next() == Some(primary))
        });
        if let Some(found) = found {
            if !chosen.contains(&found) {
                chosen.push(found);
            }
        }
    }
    chosen.iter().map(|s| NSString::from_str(s)).collect()
}

fn request() -> Retained<VNRecognizeTextRequest> {
    let request = VNRecognizeTextRequest::new();
    request.setRecognitionLevel(VNRequestTextRecognitionLevel::Accurate);
    request.setUsesLanguageCorrection(true);
    request.setAutomaticallyDetectsLanguage(true);
    let languages = languages(&request);
    if !languages.is_empty() {
        request.setRecognitionLanguages(&NSArray::from_retained_slice(&languages));
    }
    request
}

fn perform(
    handler: &VNImageRequestHandler,
    request: &VNRecognizeTextRequest,
) -> Result<String, String> {
    let base: &VNRequest = request;
    handler
        .performRequests_error(&NSArray::from_slice(&[base]))
        .map_err(|e| e.localizedDescription().to_string())?;
    let mut lines = Vec::new();
    if let Some(results) = request.results() {
        for observation in results.iter() {
            if let Some(best) = observation.topCandidates(1).firstObject() {
                lines.push(best.string().to_string());
            }
        }
    }
    Ok(lines.join("\n"))
}

/// The words in one encoded picture, in any format macOS opens. How the camera held it
/// is taken from the picture itself.
pub fn read_picture(bytes: &[u8]) -> Result<String, String> {
    autoreleasepool(|_| {
        let data = NSData::with_bytes(bytes);
        let handler = VNImageRequestHandler::initWithData_options(
            VNImageRequestHandler::alloc(),
            &data,
            &NSDictionary::new(),
        );
        perform(&handler, &request())
    })
}

fn orientation(source: &CGImageSource, index: usize) -> CGImagePropertyOrientation {
    let value = unsafe { source.properties_at_index(index, None) }.and_then(|properties| {
        let properties: &CFDictionary<CFString, CFType> = unsafe { properties.cast_unchecked() };
        properties
            .get(unsafe { kCGImagePropertyOrientation })
            .and_then(|value| value.downcast::<CFNumber>().ok())
            .and_then(|number| number.as_i32())
    });
    match value {
        Some(2) => CGImagePropertyOrientation::UpMirrored,
        Some(3) => CGImagePropertyOrientation::Down,
        Some(4) => CGImagePropertyOrientation::DownMirrored,
        Some(5) => CGImagePropertyOrientation::LeftMirrored,
        Some(6) => CGImagePropertyOrientation::Right,
        Some(7) => CGImagePropertyOrientation::RightMirrored,
        Some(8) => CGImagePropertyOrientation::Left,
        _ => CGImagePropertyOrientation::Up,
    }
}

/// The words of a picture file. A multi page TIFF, as scanners and fax programs write
/// it, is read page by page.
pub fn read_image_file(bytes: &[u8]) -> Result<String, String> {
    let is_tiff = bytes.starts_with(b"II*\0") || bytes.starts_with(b"MM\0*");
    if !is_tiff {
        return read_picture(bytes);
    }
    let data: CFRetained<CFData> = CFData::from_bytes(bytes);
    let Some(source) = (unsafe { CGImageSource::with_data(&data, None) }) else {
        return read_picture(bytes);
    };
    let frames = unsafe { source.count() };
    if frames <= 1 {
        return read_picture(bytes);
    }
    let mut pages = Vec::new();
    for index in 0..frames.min(MAX_FRAMES) {
        let text = autoreleasepool(|_| {
            let Some(image) = (unsafe { source.image_at_index(index, None) }) else {
                return Err(format!("page {} cannot be opened", index + 1));
            };
            let handler = unsafe {
                VNImageRequestHandler::initWithCGImage_orientation_options(
                    VNImageRequestHandler::alloc(),
                    &image,
                    orientation(&source, index),
                    &NSDictionary::new(),
                )
            };
            perform(&handler, &request())
        })?;
        pages.push(text);
    }
    Ok(pages.join("\n\n"))
}
