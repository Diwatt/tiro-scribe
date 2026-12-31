import Toast from 'react-native-toast-message';
import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import type { TranslationFunctions } from '@/Localization';

/** FailureNotifier - the app-wide failure popup surface: it shows the localized
 * sentence of an async failure the caller already logged. */
export class FailureNotifier {
    public constructor(private readonly localization: Localization) {}

    /** Shows the global error popup carrying an already localized sentence. */
    public notify(message: (Ll: TranslationFunctions) => string): void {
        Toast.show({ type: 'error', text1: message(this.localization.getLL()) });
    }
}

Container.register(FailureNotifier, () => new FailureNotifier(Container.get(Localization)));
