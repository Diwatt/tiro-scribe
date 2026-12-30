import { passwordStrength } from 'check-password-strength';
import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { PasswordStrengthView } from './Value/PasswordStrengthView';

/** PasswordStrengthFormatter - the master-password gauge shared by vault creation and kit recovery. */
export class PasswordStrengthFormatter {
    public static readonly NB_LEVELS = 4;

    public constructor(private readonly localization: Localization) {}

    /** The gauge reading for the typed password; empty hides the label and empties the bar. */
    public getView(password: string): PasswordStrengthView {
        if (password === '') {
            return new PasswordStrengthView(0, '');
        }
        const ll = this.localization.getTranslationFunctions(this.localization.getLocale());
        const labels = [ll.vault.strength0(), ll.vault.strength1(), ll.vault.strength2(), ll.vault.strength3()];
        const strengthId = passwordStrength(password).id;

        return new PasswordStrengthView(
            (strengthId + 1) / PasswordStrengthFormatter.NB_LEVELS,
            labels[strengthId] ?? '',
        );
    }
}

Container.register(PasswordStrengthFormatter, () => new PasswordStrengthFormatter(Container.get(Localization)));
