import XCTest
@testable import SecureRecorder

/**
 * Tests for RecordedFileFinder
 *
 * ISOMORPHIC: These tests mirror the Android RecordedFileFinderTest
 * to ensure identical behavior across platforms.
 */
final class RecordedFileFinderTests: XCTestCase {

  private var tempDirectory: URL!

  override func setUpWithError() throws {
    tempDirectory = FileManager.default.temporaryDirectory
      .appendingPathComponent("secure-recorder-finder-test-\(UUID().uuidString)", isDirectory: true)
    try FileManager.default.createDirectory(at: tempDirectory, withIntermediateDirectories: true)
  }

  override func tearDownWithError() throws {
    try? FileManager.default.removeItem(at: tempDirectory)
  }

  func testFindsOnlyDatFilesOfTheSessionPrefix() throws {
    let orphan = tempDirectory.appendingPathComponent("encounter-abc.dat")
    try Data(repeating: 0, count: 16).write(to: orphan)
    let other = tempDirectory.appendingPathComponent("encounter-def.dat")
    try Data(repeating: 0, count: 32).write(to: other)
    try Data(repeating: 0, count: 8).write(to: tempDirectory.appendingPathComponent("voice-calibration-1.dat"))
    try Data(repeating: 0, count: 4).write(to: tempDirectory.appendingPathComponent("encounter-plain.txt"))

    let filesByPath = try RecordedFileFinder(directory: tempDirectory).find(prefix: "encounter")

    XCTAssertEqual(filesByPath.count, 2)
    XCTAssertEqual(filesByPath[orphan.path], 16)
    XCTAssertEqual(filesByPath[other.path], 32)
  }

  func testFindsNothingOnMissingDirectory() throws {
    let filesByPath = try RecordedFileFinder(
      directory: tempDirectory.appendingPathComponent("does-not-exist")
    ).find(prefix: "encounter")

    XCTAssertTrue(filesByPath.isEmpty)
  }
}
