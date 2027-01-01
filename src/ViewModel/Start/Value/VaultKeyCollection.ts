import type {
    BiometricKeyVault,
    DatabaseKeyCipher,
    DatabaseKeyfileStore,
} from '@/Security';

/** The vault's key material: its keyfile, the cipher that derives the slots and
 * the hardware-gated key the biometry slot wraps. */
export class VaultKeyCollection {
    public constructor(
        public readonly keyfile: DatabaseKeyfileStore,
        public readonly encryption: DatabaseKeyCipher,
        public readonly biometricVault: BiometricKeyVault,
    ) {}
}
