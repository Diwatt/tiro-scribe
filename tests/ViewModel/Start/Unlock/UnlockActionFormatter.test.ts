import { Localization } from '@/Localization';
import { BiometricKind } from '@/Service/Value/BiometricKind';
import { UnlockActionFormatter } from '@/ViewModel/Start/Unlock/UnlockActionFormatter';

const localization = new Localization();
const LL = localization.getLL();
const display = new UnlockActionFormatter(localization);

describe('UnlockActionFormatter', () => {
    it('shows the master password field directly without a biometric slot', () => {
        const view = display.getView(false, BiometricKind.FaceId, false);

        expect(view.isPasswordFieldVisible).toBe(true);
        expect(view.isBiometricPrimary).toBe(false);
        expect(view.primaryLabel).toBe(LL.unlockVault.submit());
        expect(view.hasPasswordLink).toBe(false);
    });

    it.each([
        [BiometricKind.FaceId, (): string => LL.unlock.withFaceId()],
        [BiometricKind.TouchId, (): string => LL.unlock.withTouchId()],
        [BiometricKind.Biometrics, (): string => LL.unlock.withBiometrics()],
    ])('leads with the %s biometric button when a slot is present', (kind, expectedLabel) => {
        const view = display.getView(true, kind, false);

        expect(view.isPasswordFieldVisible).toBe(false);
        expect(view.isBiometricPrimary).toBe(true);
        expect(view.primaryLabel).toBe(expectedLabel());
        expect(view.hasPasswordLink).toBe(true);
    });

    it('reveals the master password field once the link was used', () => {
        const view = display.getView(true, BiometricKind.FaceId, true);

        expect(view.isPasswordFieldVisible).toBe(true);
        expect(view.isBiometricPrimary).toBe(false);
        expect(view.primaryLabel).toBe(LL.unlockVault.submit());
        expect(view.hasPasswordLink).toBe(false);
    });
});
