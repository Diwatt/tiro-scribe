import XCTest
@testable import ThermalStatus

/**
 * Unit tests for ThermalHeadroomReader (iOS/iPadOS).
 * Tests match Android ThermalHeadroomReaderTest on the shared contract (a
 * normalized headroom or null when unknown); the iOS platform side estimates
 * from the raw status, so read() never returns null here, while the Android
 * reader normalizes its measured value (NaN -> null).
 */
class ThermalHeadroomReaderTests: XCTestCase {

  func testReadEstimatesNominalToZero() {
    let port = FakeThermalStatusPort(rawStatus: ProcessInfo.ThermalState.nominal.rawValue)

    XCTAssertEqual(0.0, ThermalHeadroomReader(port: port).read() ?? -1, accuracy: 0.001)
  }

  func testReadEstimatesFairToPointFour() {
    let port = FakeThermalStatusPort(rawStatus: ProcessInfo.ThermalState.fair.rawValue)

    XCTAssertEqual(0.4, ThermalHeadroomReader(port: port).read() ?? -1, accuracy: 0.001)
  }

  func testReadEstimatesSeriousToPointSeven() {
    let port = FakeThermalStatusPort(rawStatus: ProcessInfo.ThermalState.serious.rawValue)

    XCTAssertEqual(0.7, ThermalHeadroomReader(port: port).read() ?? -1, accuracy: 0.001)
  }

  func testReadEstimatesCriticalToOne() {
    let port = FakeThermalStatusPort(rawStatus: ProcessInfo.ThermalState.critical.rawValue)

    XCTAssertEqual(1.0, ThermalHeadroomReader(port: port).read() ?? -1, accuracy: 0.001)
  }

  func testReadFallsBackToCriticalEstimateForUnknownRawStatus() {
    let port = FakeThermalStatusPort(rawStatus: 99)

    XCTAssertEqual(1.0, ThermalHeadroomReader(port: port).read() ?? -1, accuracy: 0.001)
  }
}
