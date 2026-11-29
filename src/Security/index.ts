/**
 * Security barrel: crypto, recovery, device/hardware gate.
 */

export { Cryptography } from './Cryptography';
export { DatabaseKeyEncryption, type DatabaseKeyfileCreateInput } from './DatabaseKeyEncryption';
export { DatabaseKeyfile, type DatabaseKeyfileContent } from './DatabaseKeyfile';
export {
    type CompatibilityMatrix,
    DeviceCompatibilityGate,
    type PlatformRequirements,
} from './DeviceCompatibilityGate';
export { HardwareGuard } from './HardwareGuard';
export { MasterKeyVault } from './MasterKeyVault';
export { RecoveryCode } from './RecoveryCode';
export { RecoveryKit } from './RecoveryKit';
export type { CreateTherapistInput, CreateTherapistResult } from './TherapistAccount';
export { TherapistAccount } from './TherapistAccount';
