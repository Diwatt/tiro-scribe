import Foundation

/**
 * Finds the recorded files stored on disk of one directory that match a
 * session prefix: the boot sweep reads this list to shred the files no
 * encounter references anymore. A directory the app never recorded into
 * answers an empty map. ISOMORPHIC: matches the Kotlin RecordedFileFinder.
 */
final class RecordedFileFinder {

  private static let recordedExtension = "dat"

  private let directory: URL

  internal init(directory: URL) {
    self.directory = directory
  }

  /** Every `<prefix>*.dat` recorded file of the directory, by its size on disk. */
  internal func find(prefix: String) throws -> [String: Int] {
    guard isDirectory(directory) else {
      return [:]
    }
    let contents = try FileManager.default.contentsOfDirectory(
      at: directory,
      includingPropertiesForKeys: [.fileSizeKey]
    )

    var filesByPath: [String: Int] = [:]
    for url in contents where isRecordedFile(url, withPrefix: prefix) {
      let sizeBytes = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
      filesByPath[url.path] = sizeBytes
    }

    return filesByPath
  }

  private func isRecordedFile(_ url: URL, withPrefix prefix: String) -> Bool {
    let matchesSessionPrefix = url.lastPathComponent.hasPrefix(prefix)
    let isEncryptedRecording = url.pathExtension == Self.recordedExtension
    let isPlainFile = url.isFileURL && !url.hasDirectoryPath

    return isPlainFile && matchesSessionPrefix && isEncryptedRecording
  }

  private func isDirectory(_ url: URL) -> Bool {
    var isDirectory: ObjCBool = false
    FileManager.default.fileExists(atPath: url.path, isDirectory: &isDirectory)

    return isDirectory.boolValue
  }
}
