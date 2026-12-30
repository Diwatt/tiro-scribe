import { Localization } from '@/Localization';
import { KitCodeScreen } from '@/Screen/Start/KitCodeScreen';
import { RecoveryCode } from '@/Security';
import { KitCodeResult } from '@/ViewModel/Start/KitRecovery/Value/KitCodeResult';
import { collectText, expandTree, findElements, findElementsByProp } from '../../helpers/renderTree';

const LL = new Localization().getLL();

const renderScreen = (overrides: Partial<Parameters<typeof KitCodeScreen>[0]> = {}): unknown =>
    expandTree(
        KitCodeScreen({
            code: 'ABCD-EFGH-JKLM',
            codeGroups: RecoveryCode.getDisplayGroups('ABCD-EFGH-JKLM'),
            isCodeValid: RecoveryCode.isValidCode('ABCD-EFGH-JKLM'),
            result: KitCodeResult.Idle,
            onCodeChange: jest.fn(),
            onContinue: jest.fn(),
            onOpenMissing: jest.fn(),
            ...overrides,
        }),
    );

describe('KitCodeScreen', () => {
    it('shows the three code groups, the hint and the footnote above one field', () => {
        const element = renderScreen();
        const texts = collectText(element);
        const fields = findElements(element, (props) => props.secureTextEntry === false || props.autoCapitalize === 'characters');

        expect(texts).toContain(LL.kitRecovery.codeTitle());
        expect(texts).toContain(LL.kitRecovery.codeSubtitle());
        expect(texts).toContain(LL.kitRecovery.codeHint());
        expect(texts).toContain(LL.kitRecovery.codeFootnote());
        expect(texts).toContain('ABCD');
        expect(texts).toContain('EFGH');
        expect(texts).toContain('JKLM');
        expect(fields).toHaveLength(1);
    });

    it('keeps the continuation disabled until twelve valid characters are typed', () => {
        const partial = renderScreen({
            code: 'ABCD-EF',
            codeGroups: RecoveryCode.getDisplayGroups('ABCD-EF'),
            isCodeValid: RecoveryCode.isValidCode('ABCD-EF'),
        });
        const complete = renderScreen();
        const partialButton = findElementsByProp(partial, 'label', LL.kitRecovery.continue())[0];
        const completeButton = findElementsByProp(complete, 'label', LL.kitRecovery.continue())[0];

        expect(partialButton.props.isDisabled).toBe(true);
        expect(completeButton.props.isDisabled).toBe(false);
    });

    it('forwards the code edition, the continuation and the missing-kit link', () => {
        const onCodeChange = jest.fn();
        const onContinue = jest.fn();
        const onOpenMissing = jest.fn();
        const element = renderScreen({ onCodeChange, onContinue, onOpenMissing });
        const continueButton = findElementsByProp(element, 'label', LL.kitRecovery.continue())[0];
        const input = findElements(element, (props) => props.autoCapitalize === 'characters')[0];
        const missing = findElements(element, (props) => props.onPress === onOpenMissing)[0];

        (continueButton.props.onPress as () => void)();
        (input.props.onChangeText as (value: string) => void)('abcd');
        (missing.props.onPress as () => void)();

        expect(onContinue).toHaveBeenCalledTimes(1);
        expect(onCodeChange).toHaveBeenCalledWith('abcd');
        expect(onOpenMissing).toHaveBeenCalledTimes(1);
    });

    it('shows the verification state while the code is checked', () => {
        const element = renderScreen({ result: KitCodeResult.Verifying });
        const texts = collectText(element);

        expect(texts).toContain(LL.kitRecovery.verifyingTitle());
        expect(texts).toContain(LL.kitRecovery.verifyingBody());
        expect(findElementsByProp(element, 'label', LL.kitRecovery.continue())).toHaveLength(0);
    });

    it('shows the refused state while keeping the field editable', () => {
        const element = renderScreen({ result: KitCodeResult.Refused });
        const texts = collectText(element);

        expect(texts).toContain(LL.kitRecovery.codeRefusedTitle());
        expect(texts).toContain(LL.kitRecovery.codeRefusedBody());
        expect(findElements(element, (props) => props.autoCapitalize === 'characters')).toHaveLength(1);
    });

    it('shows the unreadable state with a retry action and the missing-kit link', () => {
        const onContinue = jest.fn();
        const onOpenMissing = jest.fn();
        const element = renderScreen({ result: KitCodeResult.Unreadable, onContinue, onOpenMissing });
        const texts = collectText(element);
        const retry = findElementsByProp(element, 'label', LL.shell.retry())[0];
        const missing = findElements(element, (props) => props.onPress === onOpenMissing)[0];

        expect(texts).toContain(LL.kitRecovery.codeUnreadableTitle());
        expect(texts).toContain(LL.kitRecovery.codeUnreadableBody());
        (retry.props.onPress as () => void)();
        (missing.props.onPress as () => void)();

        expect(onContinue).toHaveBeenCalledTimes(1);
        expect(onOpenMissing).toHaveBeenCalledTimes(1);
    });
});
