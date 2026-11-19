import XCTest
@testable import ThermalStatus

/**
 * Unit tests for ThermalLevelMapper (iOS/iPadOS).
 * Tests mirror Android ThermalLevelMapperTest on the levels both platforms
 * share; iOS never produces Severe (3) or Shutdown (5) (its mapping has no
 * counterpart), and unknown raw statuses fall back to Critical.
 */
class ThermalLevelMapperTests: XCTestCase {

  func testMapNominalToLevelCodeZero() {
    XCTAssertEqual(0, ThermalLevelMapper.map(rawStatus: ProcessInfo.ThermalState.nominal.rawValue))
  }

  func testMapFairToLevelCodeOne() {
    XCTAssertEqual(1, ThermalLevelMapper.map(rawStatus: ProcessInfo.ThermalState.fair.rawValue))
  }

  func testMapSeriousToLevelCodeTwo() {
    XCTAssertEqual(2, ThermalLevelMapper.map(rawStatus: ProcessInfo.ThermalState.serious.rawValue))
  }

  func testMapCriticalToLevelCodeFour() {
    XCTAssertEqual(4, ThermalLevelMapper.map(rawStatus: ProcessInfo.ThermalState.critical.rawValue))
  }

  func testMapUnknownRawStatusFallsBackToCritical() {
    XCTAssertEqual(4, ThermalLevelMapper.map(rawStatus: 99))
  }
}
