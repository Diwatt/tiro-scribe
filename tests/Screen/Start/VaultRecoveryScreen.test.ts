import { ButtonKind } from '@/Components/Primitives/ButtonKind';
import { Localization } from '@/Localization';
import { VaultRecoveryScreen } from '@/Screen/Start/VaultRecoveryScreen';
import { VaultRecoveryCause } from '@/ViewModel/Start/Recovery/Value/VaultRecoveryCause';
import { collectText, expandTree, findElements, findElementsByProp } from '../../helpers/renderTree';

const LL = new Localization().getLL();

const renderScreen = (props: Partial<Parameters<typeof VaultRecoveryScreen>[0]>): unknown =>
    expandTree(VaultRecoveryScreen({ cause: VaultRecoveryCause.InterruptedSetup, ...props }));

describe('VaultRecoveryScreen', () => {
    it('presents an interrupted setup as an unfinished vault with a single reset action', () => {
        const element = renderScreen({ cause: VaultRecoveryCause.InterruptedSetup });
        const texts = collectText(element);

        expect(texts).toContain(LL.vaultRecovery.title());
        expect(texts).toContain(LL.vaultRecovery.message());
        expect(findElementsByProp(element, 'label', LL.vaultRecovery.reset())).toHaveLength(1);
        expect(findElementsByProp(element, 'label', LL.vaultRecovery.retry())).toHaveLength(0);
    });

    it('presents a vault that will not open with the retry action first and the reset second', () => {
        const onRetry = jest.fn();
        const onProposeReset = jest.fn();
        const element = renderScreen({
            cause: VaultRecoveryCause.WontOpen,
            onRetry,
            onProposeReset,
        });
        const texts = collectText(element);
        const retry = findElementsByProp(element, 'label', LL.vaultRecovery.retry())[0];
        const reset = findElementsByProp(element, 'label', LL.vaultRecovery.resetVault())[0];

        expect(texts).toContain(LL.vaultRecovery.wontOpenTitle());
        expect(texts).toContain(LL.vaultRecovery.wontOpenMessage());
        expect(retry.props.kind ?? ButtonKind.Primary).toBe(ButtonKind.Primary);
        expect(reset.props.kind).toBe(ButtonKind.Outline);

        (retry.props.onPress as () => void)();
        (reset.props.onPress as () => void)();

        expect(onRetry).toHaveBeenCalledTimes(1);
        expect(onProposeReset).toHaveBeenCalledTimes(1);
    });

    it('confirms the interrupted-setup reset behind an explicit destructive step', () => {
        const onConfirmReset = jest.fn();
        const onCancelReset = jest.fn();
        const element = renderScreen({
            cause: VaultRecoveryCause.InterruptedSetup,
            isAwaitingConfirmation: true,
            onConfirmReset,
            onCancelReset,
        });
        const erase = findElementsByProp(element, 'label', LL.vaultRecovery.confirmErase())[0];
        const cancel = findElementsByProp(element, 'label', LL.vaultRecovery.confirmCancel())[0];

        expect(collectText(element)).toContain(LL.vaultRecovery.confirmBody());
        (erase.props.onPress as () => void)();
        (cancel.props.onPress as () => void)();

        expect(onConfirmReset).toHaveBeenCalledTimes(1);
        expect(onCancelReset).toHaveBeenCalledTimes(1);
    });

    it('keeps the sessions as the primary confirmation and the erase as a danger outline', () => {
        const onConfirmReset = jest.fn();
        const onCancelReset = jest.fn();
        const element = renderScreen({
            cause: VaultRecoveryCause.WontOpen,
            isAwaitingConfirmation: true,
            onConfirmReset,
            onCancelReset,
        });
        const texts = collectText(element);
        const keep = findElementsByProp(element, 'label', LL.vaultRecovery.confirmKeep())[0];
        const eraseAll = findElementsByProp(element, 'label', LL.vaultRecovery.confirmEraseAll())[0];

        expect(texts).toContain(LL.vaultRecovery.confirmWontOpenBody());
        expect(keep.props.kind ?? ButtonKind.Primary).toBe(ButtonKind.Primary);
        expect(eraseAll.props.kind).toBe(ButtonKind.DangerOutline);

        (keep.props.onPress as () => void)();
        (eraseAll.props.onPress as () => void)();

        expect(onCancelReset).toHaveBeenCalledTimes(1);
        expect(onConfirmReset).toHaveBeenCalledTimes(1);
    });

    it('shows the reset failure as a danger notice', () => {
        const element = renderScreen({
            cause: VaultRecoveryCause.InterruptedSetup,
            error: LL.vaultRecovery.errorReset(),
        });

        expect(collectText(element)).toContain(LL.vaultRecovery.errorReset());
    });

    it('never shows the technical orphan detail on screen', () => {
        const element = renderScreen({ cause: VaultRecoveryCause.InterruptedSetup });
        const texts = collectText(element).join(' ');

        expect(texts).not.toContain('setup interrupted');
        expect(texts).not.toContain('keyfile orphan');
        expect(findElements(element, (props) => props.tone === 'danger' && props.text !== undefined)).toHaveLength(0);
    });
});
