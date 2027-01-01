import type { DeviceCompatibilityVerifier } from '@/Security/DeviceCompatibilityVerifier';
import type { DocumentExporter } from '@/ViewModel/Encounter/Export/DocumentExporter';
import type { VaultRecoveryState } from '../Recovery/VaultRecoveryState';
import type { VaultFileStore } from '../VaultFileStore';

/** What a cold boot touches: the device gate, the vault files' state, the orphan
 * recovery that answers a broken vault and the document cache to sweep. */
export class ColdBootCollection {
    public constructor(
        public readonly deviceGate: DeviceCompatibilityVerifier,
        public readonly vaultLifecycle: VaultFileStore,
        public readonly orphanRecovery: VaultRecoveryState,
        public readonly documentExporter: DocumentExporter,
    ) {}
}
