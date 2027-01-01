import type { BrokenVaultCause } from './BrokenVaultCause';

/** What the vault recovery screen renders: its cause, the armed destructive
 * confirmation, the busy flag and the reset failure message. */
export class BrokenVaultView {
    public constructor(
        public readonly cause: BrokenVaultCause,
        public readonly isAwaitingConfirmation: boolean,
        public readonly isBusy: boolean,
        public readonly error: string | null,
    ) {}
}
