import type { PasswordStrengthView } from '../../Value/PasswordStrengthView';
import type { KitPasswordResult } from './KitPasswordResult';

/** What the new-password screen renders: both fields, the strength gauge, the
 * save outcome and its validation message. */
export class KitNewPasswordView {
    public constructor(
        public readonly password: string,
        public readonly confirmation: string,
        public readonly strength: PasswordStrengthView,
        public readonly result: KitPasswordResult,
        public readonly validationError: string | null,
    ) {}
}
