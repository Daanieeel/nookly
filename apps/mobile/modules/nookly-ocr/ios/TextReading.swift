import Foundation
import ImageIO
import PDFKit
import UIKit
import Vision

/// The words of a file, read on this device. Reads the file only; it never writes to or
/// moves it. One page or picture at a time, so a long document stays within the memory a
/// phone gives an app.
enum TextReading {
  /// Why a file could not be read. The names are the app's (`ReadFailure`).
  enum Failure: String, Error {
    case locked, damaged, unavailable, missing
  }

  /// A PDF page with less text of its own than this is also read as a picture: scans
  /// often carry only a page number.
  private static let shortPage = 40
  /// The longest side a page or picture is read at, in pixels.
  private static let longestSide = 3500
  private static let maxPages = 2000
  private static let maxFrames = 500
  private static let maxCharacters = 10_000_000
  private static let maxTextBytes = 20 * 1024 * 1024
  private static let baseLanguages = ["en-US", "de-DE"]

  static func unlocks(_ url: URL, password: String) -> Bool {
    guard let document = PDFDocument(url: url) else { return false }
    return !document.isLocked || document.unlock(withPassword: password)
  }

  static func read(_ url: URL, kind: String, password: String? = nil) throws -> String {
    guard FileManager.default.fileExists(atPath: url.path) else { throw Failure.missing }
    let text: String
    switch kind {
    case "pdf": text = try pdf(url, password: password)
    case "image": text = try picture(url)
    case "text": text = try plain(url)
    default: throw Failure.unavailable
    }
    // Symbols alone, from a page whose letters cannot be made out, are no words.
    if kind != "text" && !text.contains(where: { $0.isLetter || $0.isNumber }) { return "" }
    return String(text.prefix(maxCharacters))
  }

  private static func pdf(_ url: URL, password: String?) throws -> String {
    guard let document = PDFDocument(url: url) else {
      // A picture under a PDF's name is still a picture.
      if CGImageSourceCreateWithURL(url as CFURL, nil).flatMap(CGImageSourceGetType) != nil {
        return try picture(url)
      }
      throw Failure.damaged
    }
    if document.isLocked {
      guard let password, document.unlock(withPassword: password) else { throw Failure.locked }
    }
    var pages: [String] = []
    var length = 0
    for index in 0..<min(document.pageCount, maxPages) {
      let text: String = try autoreleasepool {
        guard let page = document.page(at: index) else { return "" }
        let own = page.string?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if own.count >= shortPage { return own }
        guard let image = rendered(page) else { return own }
        let seen = try recognize(image, orientation: .up)
        return seen.count > own.count ? seen : own
      }
      pages.append(text)
      length += text.count
      if length >= maxCharacters { break }
    }
    return pages.joined(separator: "\n\n")
  }

  /// The page as a picture, as large as recognition needs.
  private static func rendered(_ page: PDFPage) -> CGImage? {
    let bounds = page.bounds(for: .cropBox)
    guard bounds.width > 0, bounds.height > 0 else { return nil }
    let turned = page.rotation % 180 != 0
    let size = turned ? CGSize(width: bounds.height, height: bounds.width) : bounds.size
    // About 200 dots per inch for a page of paper, less for a very large one.
    let scale = min(CGFloat(longestSide) / max(size.width, size.height), 3)
    let target = CGSize(width: size.width * scale, height: size.height * scale)
    return page.thumbnail(of: target, for: .cropBox).cgImage
  }

  private static func picture(_ url: URL) throws -> String {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { throw Failure.damaged }
    // A TIFF holds a scanned document's pages; other formats' frames are animation.
    let type = CGImageSourceGetType(source) as String?
    let frames = type == "public.tiff" ? min(CGImageSourceGetCount(source), maxFrames) : 1
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      // Turned the way the camera held it.
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: longestSide,
    ]
    var pages: [String] = []
    for index in 0..<max(frames, 1) {
      let text: String = try autoreleasepool {
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, index, options as CFDictionary)
        else { throw Failure.damaged }
        return try recognize(image, orientation: .up)
      }
      pages.append(text)
    }
    return pages.joined(separator: "\n\n")
  }

  private static func recognize(
    _ image: CGImage, orientation: CGImagePropertyOrientation
  ) throws -> String {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = true
    request.automaticallyDetectsLanguage = true
    let languages = chosenLanguages(request)
    if !languages.isEmpty { request.recognitionLanguages = languages }
    do {
      try VNImageRequestHandler(cgImage: image, orientation: orientation).perform([request])
    } catch {
      throw Failure.unavailable
    }
    return (request.results ?? [])
      .compactMap { $0.topCandidates(1).first?.string }
      .joined(separator: "\n")
  }

  /// The person's languages that Vision can read, best first, then English and German.
  private static func chosenLanguages(_ request: VNRecognizeTextRequest) -> [String] {
    guard let supported = try? request.supportedRecognitionLanguages() else { return [] }
    var chosen: [String] = []
    for wanted in Locale.preferredLanguages + baseLanguages {
      let primary = wanted.split(separator: "-").first
      let found =
        supported.first { $0 == wanted }
        ?? supported.first { $0.split(separator: "-").first == primary }
      if let found, !chosen.contains(found) { chosen.append(found) }
    }
    return chosen
  }

  private static func plain(_ url: URL) throws -> String {
    let handle = try FileHandle(forReadingFrom: url)
    defer { try? handle.close() }
    let data = try handle.read(upToCount: maxTextBytes) ?? Data()
    if data.starts(with: [0xFF, 0xFE]) || data.starts(with: [0xFE, 0xFF]) {
      return String(data: data, encoding: .utf16) ?? ""
    }
    // A NUL byte means it is not text after all.
    if data.contains(0) { throw Failure.damaged }
    if let text = String(data: data, encoding: .utf8) { return text }
    // Cut in the middle of a character, or an older Windows encoding.
    if data.count == maxTextBytes { return String(decoding: data, as: UTF8.self) }
    return String(data: data, encoding: .windowsCP1252) ?? String(decoding: data, as: UTF8.self)
  }
}
