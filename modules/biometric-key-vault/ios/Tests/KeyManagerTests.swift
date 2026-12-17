import LocalAuthentication
import XCTest
import Security
@testable import BiometricKeyVault

/**
 * Unit tests for the biometric KeyManager (iOS/iPadOS).
 * Tests mirror the Android KeyManagerTest structure and naming.
 */
class KeyManagerTests: XCTestCase {
  var keyManager: KeyManager!

  override func setUpWithError() throws {
    try super.setUpWithError()
    keyManager = KeyManager()
    try assertKeychainIsUsable()
  }

  private func assertKeychainIsUsable() throws {
    let probe: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: "expo.modules.biometrickeyvault",
      kSecAttrAccount as String: "keychain_availability_probe"
    ]
    let status = SecItemAdd(probe as CFDictionary, nil)
    try XCTSkipUnless(
      status == errSecSuccess || status == errSecDuplicateItem,
      "Keychain unavailable in the unhosted SwiftPM xctest runner (SecItemAdd status \(status)); run these tests from an entitled test host (pod/Xcode target)"
    )
    SecItemDelete(probe as CFDictionary)
  }

  override func tearDown() {
    keyManager.deleteKey(alias: "test_alias")
    keyManager = nil
    super.tearDown()
  }

  func testCreateBiometricKeyAndDeleteKey() throws {
    let context = LAContext()
    var policyError: NSError?
    let canUseBiometrics = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &policyError)
    try XCTSkipUnless(canUseBiometrics, "Biometrics unavailable in this test host")

    // Creation only stores the gated item; retrieval needs a biometric prompt
    // (device-only), so this asserts store/delete without evaluating a policy.
    try keyManager.createBiometricKey(alias: "test_alias")

    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: "expo.modules.biometrickeyvault",
      kSecAttrAccount as String: "test_alias"
    ]
    var result: AnyObject?
    let createdStatus = SecItemCopyMatching(query as CFDictionary, &result)
    XCTAssertEqual(errSecSuccess, createdStatus, "createBiometricKey should store the gated key")

    keyManager.deleteKey(alias: "test_alias")

    let deletedStatus = SecItemCopyMatching(query as CFDictionary, &result)
    XCTAssertEqual(errSecItemNotFound, deletedStatus, "deleteKey should remove the gated key")
  }
}
