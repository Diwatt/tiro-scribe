import LocalAuthentication
import XCTest
@testable import BiometricKeyVault

/**
 * Unit tests for BiometricCipher (iOS/iPadOS).
 * Tests match Android BiometricCipherTest structure and naming.
 *
 * The prompt-authenticated happy paths need biometric hardware, so they are
 * covered on device; these tests pin every branch that resolves (or rejects)
 * before the prompt is shown.
 */
class BiometricCipherTests: XCTestCase {

  func testDecryptRejectsInvalidBase64WithoutPrompting() async {
    let cipher = BiometricCipher(keyManager: KeyManager())

    do {
      _ = try await cipher.decrypt(alias: "test_alias", ciphertextBase64: "!!!not-base64!!!", promptTitle: "title", cancelTitle: "cancel")
      XCTFail("decrypt should throw on malformed base64")
    } catch let error as BiometricKeyError {
      guard case .keychainError(let message) = error else {
        return XCTFail("unexpected BiometricKeyError: \(error)")
      }
      XCTAssertEqual(message, "Invalid biometric ciphertext")
    } catch {
      XCTFail("unexpected error type: \(error)")
    }
  }

  func testEncryptFailsWhenBiometricsAreUnavailable() async throws {
    let context = LAContext()
    var policyError: NSError?
    let canUseBiometrics = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &policyError)
    try XCTSkipIf(canUseBiometrics, "Biometrics available on this host: the prompt would block the test")

    let cipher = BiometricCipher(keyManager: KeyManager())

    do {
      _ = try await cipher.encrypt(alias: "test_alias", plaintext: "db-key", promptTitle: "title", cancelTitle: "cancel")
      XCTFail("encrypt should throw when biometrics are unavailable")
    } catch is BiometricKeyError {
      // Expected: the prompt cannot be evaluated on this host.
    }
  }
}
