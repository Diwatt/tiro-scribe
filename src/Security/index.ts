/**
 * Security barrel: crypto, recovery, device/hardware verification.
 */

export { BiocodeProjectionKey } from './BiocodeProjectionKey';
export { BiometricKeyVault } from './BiometricKeyVault';
export { Cryptography } from './Cryptography';
export { DatabaseKeyCipher, type DatabaseKeyfileCreateInput } from './DatabaseKeyCipher';
export { type DatabaseKeyfileContent, DatabaseKeyfileStore } from './DatabaseKeyfileStore';
export {
    type CompatibilityMatrix,
    DEFAULT_MATRIX,
    DeviceCompatibilityVerifier,
    type PlatformRequirements,
} from './DeviceCompatibilityVerifier';
export { HardwareVerifier } from './HardwareVerifier';
export { RecoveryCode } from './RecoveryCode';
export { RecoveryKitExporter } from './RecoveryKitExporter';
export type { CreateTherapistInput, CreateTherapistResult } from './TherapistAccount';
export { TherapistAccount } from './TherapistAccount';
