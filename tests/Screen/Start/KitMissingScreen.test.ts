import { ButtonKind } from '@/Components/Primitives/ButtonKind';
import { Localization } from '@/Localization';
import { KitMissingScreen } from '@/Screen/Start/KitMissingScreen';
import { collectText, expandTree, findElements, findElementsByProp } from '../../helpers/renderTree';

const LL = new Localization().getLL();

const renderScreen = (overrides: Partial<Parameters<typeof KitMissingScreen>[0]> = {}): unknown =>
    expandTree(
        KitMissingScreen({
            onEnterCode: jest.fn(),
            onRetryPassword: jest.fn(),
            onResetVault: jest.fn(),
            ...overrides,
        }),
    );

describe('KitMissingScreen', () => {
    it('lists where to look for the kit and warns before the last-resort reset', () => {
        const element = renderScreen();
        const texts = collectText(element);

        expect(texts).toContain(LL.kitRecovery.missingTitle());
        expect(texts).toContain(LL.kitRecovery.missingBody());
        expect(texts).toContain(LL.kitRecovery.whereTitle());
        expect(texts).toContain(LL.kitRecovery.wherePrinted());
        expect(texts).toContain(LL.kitRecovery.wherePdf());
        expect(texts).toContain(LL.kitRecovery.whereManager());
        expect(texts).toContain(LL.kitRecovery.resetWarning());
        expect(texts).toContain(LL.kitRecovery.resetVault());
    });

    it('leads with entering the code and keeps the password retry as an outline action', () => {
        const element = renderScreen();
        const enterCode = findElementsByProp(element, 'label', LL.kitRecovery.enterCode())[0];
        const retryPassword = findElementsByProp(element, 'label', LL.kitRecovery.retryPassword())[0];

        expect(enterCode.props.kind ?? ButtonKind.Primary).toBe(ButtonKind.Primary);
        expect(retryPassword.props.kind).toBe(ButtonKind.Outline);
    });

    it('forwards the code entry, the password retry and the reset link', () => {
        const onEnterCode = jest.fn();
        const onRetryPassword = jest.fn();
        const onResetVault = jest.fn();
        const element = renderScreen({ onEnterCode, onRetryPassword, onResetVault });
        const enterCode = findElementsByProp(element, 'label', LL.kitRecovery.enterCode())[0];
        const retryPassword = findElementsByProp(element, 'label', LL.kitRecovery.retryPassword())[0];
        const reset = findElements(element, (props) => props.onPress === onResetVault)[0];

        (enterCode.props.onPress as () => void)();
        (retryPassword.props.onPress as () => void)();
        (reset.props.onPress as () => void)();

        expect(onEnterCode).toHaveBeenCalledTimes(1);
        expect(onRetryPassword).toHaveBeenCalledTimes(1);
        expect(onResetVault).toHaveBeenCalledTimes(1);
    });
});
