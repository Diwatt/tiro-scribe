import { Localization } from '@/Localization';
import { KitNewPasswordScreen } from '@/Screen/Start/KitNewPasswordScreen';
import { KitPasswordResult } from '@/ViewModel/Start/KitRecovery/Value/KitPasswordResult';
import { collectText, expandTree, findElements, findElementsByProp } from '../../helpers/renderTree';

const LL = new Localization().getLL();

const renderScreen = (overrides: Partial<Parameters<typeof KitNewPasswordScreen>[0]> = {}): unknown =>
    expandTree(
        KitNewPasswordScreen({
            password: 'Correct-Horse-Battery-Staple-42!',
            confirmation: 'Correct-Horse-Battery-Staple-42!',
            strength: 1,
            strengthLabel: 'Strong',
            result: KitPasswordResult.Idle,
            onPasswordChange: jest.fn(),
            onConfirmationChange: jest.fn(),
            onSubmit: jest.fn(),
            ...overrides,
        }),
    );

describe('KitNewPasswordScreen', () => {
    it('shows the accepted-code notice, the two masked fields, the gauge and the valid-kit reminder', () => {
        const element = renderScreen();
        const texts = collectText(element);
        const fields = findElements(element, (props) => props.secureTextEntry === true);

        expect(texts).toContain(LL.kitRecovery.newPasswordTitle());
        expect(texts).toContain(LL.kitRecovery.newPasswordSubtitle());
        expect(texts).toContain(LL.kitRecovery.codeAccepted());
        expect(texts).toContain(LL.kitRecovery.newPasswordLabel());
        expect(texts).toContain(LL.kitRecovery.confirmationLabel());
        expect(texts).toContain('Strong');
        expect(texts).toContain(LL.kitRecovery.kitStaysValid());
        expect(fields).toHaveLength(2);
    });

    it('forwards the password, the confirmation and the save action', () => {
        const onPasswordChange = jest.fn();
        const onConfirmationChange = jest.fn();
        const onSubmit = jest.fn();
        const element = renderScreen({ onPasswordChange, onConfirmationChange, onSubmit });
        const fields = findElements(element, (props) => props.secureTextEntry === true);
        const save = findElementsByProp(element, 'label', LL.kitRecovery.saveAndOpen())[0];

        (fields[0].props.onChangeText as (value: string) => void)('new-password');
        (fields[1].props.onChangeText as (value: string) => void)('new-password');
        (save.props.onPress as () => void)();

        expect(onPasswordChange).toHaveBeenCalledWith('new-password');
        expect(onConfirmationChange).toHaveBeenCalledWith('new-password');
        expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    it('shows a validation error as a danger notice', () => {
        const element = renderScreen({ validationError: LL.kitRecovery.passwordMismatch() });

        expect(collectText(element)).toContain(LL.kitRecovery.passwordMismatch());
    });

    it('locks the fields and shows a loading save while the password is saved', () => {
        const element = renderScreen({ result: KitPasswordResult.Saving });
        const save = findElementsByProp(element, 'label', LL.kitRecovery.saveAndOpen())[0];
        const fields = findElements(element, (props) => props.secureTextEntry === true);

        expect(save.props.isLoading).toBe(true);
        expect(save.props.isDisabled).toBe(true);
        expect(fields.every((field) => field.props.editable === false)).toBe(true);
    });

    it('shows the save-failure state with its retry action', () => {
        const onSubmit = jest.fn();
        const element = renderScreen({ result: KitPasswordResult.Failed, onSubmit });
        const texts = collectText(element);
        const retry = findElementsByProp(element, 'label', LL.shell.retry())[0];

        expect(texts).toContain(LL.kitRecovery.passwordNotSavedTitle());
        expect(texts).toContain(LL.kitRecovery.passwordNotSavedBody());
        expect(findElements(element, (props) => props.secureTextEntry === true)).toHaveLength(0);
        (retry.props.onPress as () => void)();

        expect(onSubmit).toHaveBeenCalledTimes(1);
    });
});
