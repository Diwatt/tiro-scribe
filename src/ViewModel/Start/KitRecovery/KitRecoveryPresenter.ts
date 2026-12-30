import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { RecoveryCode } from '@/Security';
import { PasswordStrengthFormatter } from '../PasswordStrengthFormatter';
import type { KitCodeResult } from './Value/KitCodeResult';
import { KitCodeView } from './Value/KitCodeView';
import { KitNewPasswordView } from './Value/KitNewPasswordView';
import type { KitPasswordResult } from './Value/KitPasswordResult';

/** KitRecoveryPresenter - the recovery-kit wording: the code groups and
 * validity, the new-password gauge and the validation messages. */
export class KitRecoveryPresenter {
    public constructor(
        private readonly localization: Localization,
        private readonly passwordStrengthFormatter: PasswordStrengthFormatter,
    ) {}

    public getCodeView(code: string, result: KitCodeResult): KitCodeView {
        return new KitCodeView(code, RecoveryCode.getDisplayGroups(code), RecoveryCode.isValidCode(code), result);
    }

    public getNewPasswordView(
        password: string,
        confirmation: string,
        result: KitPasswordResult,
        validationError: string | null,
    ): KitNewPasswordView {
        return new KitNewPasswordView(
            password,
            confirmation,
            this.passwordStrengthFormatter.getView(password),
            result,
            validationError,
        );
    }

    public getPasswordMismatchMessage(): string {
        return this.localization.getLL().kitRecovery.passwordMismatch();
    }

    public getPasswordTooShortMessage(): string {
        return this.localization.getLL().kitRecovery.passwordTooShort();
    }
}

Container.register(
    KitRecoveryPresenter,
    () => new KitRecoveryPresenter(Container.get(Localization), Container.get(PasswordStrengthFormatter)),
);
