import type { VaultRecoveryCause } from './VaultRecoveryCause';

/** What the vault recovery screen renders: its cause, the armed destructive
 * confirmation, the busy flag and the reset failure message. */
export class VaultRecoveryView {
    public constructor(
        public readonly cause: VaultRecoveryCause,
        public readonly isAwaitingConfirmation: boolean,
        public readonly isBusy: boolean,
        public readonly error: string | null,
    ) {}
}
