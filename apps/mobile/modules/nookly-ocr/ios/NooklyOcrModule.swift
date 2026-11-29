import ExpoModulesCore

/// Reads the text of a stored file on this device (PDFKit and Vision). Nothing is sent
/// anywhere.
public class NooklyOcrModule: Module {
  /// One file at a time, behind whatever the person is doing.
  private let queue = DispatchQueue(label: "app.nookly.ocr", qos: .utility)

  public func definition() -> ModuleDefinition {
    Name("NooklyOcr")

    /// The words of the file at `uri`, read as `kind` says (`pdf`, `image` or `text`),
    /// opening a locked PDF with `password`. Resolves with a status either way; a file
    /// that can't be read says why.
    AsyncFunction("read") { (uri: String, kind: String, password: String?) -> [String: String] in
      guard let url = URL(string: uri), url.isFileURL else {
        return ["status": "failed", "reason": "missing"]
      }
      do {
        let text = try TextReading.read(url, kind: kind, password: password)
        if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
          return ["status": "empty"]
        }
        return ["status": "text", "text": text]
      } catch let failure as TextReading.Failure {
        return ["status": "failed", "reason": failure.rawValue]
      } catch {
        return ["status": "failed", "reason": "damaged"]
      }
    }
    .runOnQueue(queue)

    /// Whether `password` opens the locked PDF at `uri`. Apart from the reading queue, so
    /// the person is not kept waiting behind a long file.
    AsyncFunction("unlocks") { (uri: String, password: String) -> Bool in
      guard let url = URL(string: uri), url.isFileURL else { return false }
      return TextReading.unlocks(url, password: password)
    }
  }
}
