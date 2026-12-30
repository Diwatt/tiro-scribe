import type { UnlockActionView } from './UnlockActionView';

/** What the unlock gate renders: its action layout, the typed password and the failure state. */
export class UnlockView {
    public constructor(
        public readonly action: UnlockActionView,
        public readonly password: string,
        public readonly error: string | null,
        public readonly isRecoveryOffered: boolean,
        public readonly isBusy: boolean,
    ) {}
}
