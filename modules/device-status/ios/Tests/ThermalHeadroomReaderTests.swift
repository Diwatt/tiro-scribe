import XCTest
@testable import DeviceStatus

/**
 * Unit tests for ThermalHeadroomReader (iOS/iPadOS).
 * Tests match Android ThermalHeadroomReaderTest on the shared contract: the
 * reader normalizes the port's raw headroom and answers nil when the platform
 * cannot (NaN). IOS SPECIFICITY: the platform exposes no headroom API, so the
 * real port always answers NaN and read() always answers nil whatever the
 * thermal state - the TypeScript layer estimates the headroom from the level
 * and flags it unmeasured. The rate limiting (cache of the last answer) is
 * Android only: a NaN answer costs nothing to read here.
 */
class ThermalHeadroomReaderTests: XCTestCase {

  func testReadAnswersThePortHeadroomWhenThePortMeasuresOne() {
    let port = FakeThermalStatusPort(rawStatus: ProcessInfo.ThermalState.nominal.rawValue, rawHeadroom: 0.42)

    XCTAssertEqual(0.42, ThermalHeadroomReader(port: port).read() ?? -1, accuracy: 0.001)
  }

  func testReadAnswersNilWhenThePortCannotAnswer() {
    let port = FakeThermalStatusPort(rawStatus: ProcessInfo.ThermalState.nominal.rawValue)

    XCTAssertNil(ThermalHeadroomReader(port: port).read())
  }

  func testReadAnswersNilWhenThePortCannotAnswerWhateverTheThermalState() {
    // the reader never turns a thermal level into a headroom
    let thermalStates = [
        ProcessInfo.ThermalState.nominal.rawValue,
        ProcessInfo.ThermalState.fair.rawValue,
        ProcessInfo.ThermalState.serious.rawValue,
        ProcessInfo.ThermalState.critical.rawValue,
        99,
    ]

    for rawStatus in thermalStates {
        let port = FakeThermalStatusPort(rawStatus: rawStatus)

        XCTAssertNil(ThermalHeadroomReader(port: port).read(), "thermal state \(rawStatus) must not be estimated")
    }
  }
}
