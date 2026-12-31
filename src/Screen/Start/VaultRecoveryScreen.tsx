import { CircleAlert, Vault } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, Notice, PillButton, ScreenFrame, Text, TiroMark } from '@/Components';
import { useLocalization } from '@/Localization';
import { VaultRecoveryCause } from '@/ViewModel/Start/Recovery/Value/VaultRecoveryCause';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';

interface Props {
    cause: VaultRecoveryCause;
    isAwaitingConfirmation?: boolean;
    isBusy?: boolean;
    error?: string | null;
    onRetry?: () => void;
    onProposeReset?: () => void;
    onCancelReset?: () => void;
    onConfirmReset?: () => void;
}

/** Recovery screen for a vault that cannot be used: an interrupted setup, or a
 * complete vault that fails to open (retry first). The reset stays behind an
 * explicit destructive confirmation — the boot never crashes on this state. */
export function VaultRecoveryScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const isWontOpen = props.cause === VaultRecoveryCause.WontOpen;
    let title = LL.vaultRecovery.title();
    let message = LL.vaultRecovery.message();
    if (isWontOpen && props.isAwaitingConfirmation === true) {
        title = LL.vaultRecovery.confirmWontOpenTitle();
        message = LL.vaultRecovery.confirmWontOpenMessage();
    } else if (isWontOpen) {
        title = LL.vaultRecovery.wontOpenTitle();
        message = LL.vaultRecovery.wontOpenMessage();
    }

    let footer: React.JSX.Element;
    if (props.isAwaitingConfirmation === true) {
        footer = isWontOpen ? (
            <View style={STYLES.confirmStack}>
                <Notice text={LL.vaultRecovery.confirmWontOpenBody()} icon={CircleAlert} tone={Tone.Danger} />
                <PillButton
                    label={LL.vaultRecovery.confirmKeep()}
                    onPress={props.onCancelReset}
                    isDisabled={props.isBusy === true}
                />
                <PillButton
                    label={LL.vaultRecovery.confirmEraseAll()}
                    kind={ButtonKind.DangerOutline}
                    onPress={props.onConfirmReset}
                    isDisabled={props.isBusy === true}
                />
            </View>
        ) : (
            <View style={STYLES.confirmStack}>
                <Notice text={LL.vaultRecovery.confirmBody()} icon={CircleAlert} tone={Tone.Danger} />
                <PillButton
                    label={LL.vaultRecovery.confirmErase()}
                    onPress={props.onConfirmReset}
                    isDisabled={props.isBusy === true}
                />
                <PillButton
                    label={LL.vaultRecovery.confirmCancel()}
                    kind={ButtonKind.Outline}
                    onPress={props.onCancelReset}
                    isDisabled={props.isBusy === true}
                />
            </View>
        );
    } else {
        footer = isWontOpen ? (
            <View style={STYLES.confirmStack}>
                <PillButton
                    label={LL.vaultRecovery.retry()}
                    onPress={props.onRetry}
                    isDisabled={props.isBusy === true}
                />
                <PillButton
                    label={LL.vaultRecovery.resetVault()}
                    kind={ButtonKind.Outline}
                    onPress={props.onProposeReset}
                    isDisabled={props.isBusy === true}
                />
            </View>
        ) : (
            <PillButton
                label={LL.vaultRecovery.reset()}
                onPress={props.onProposeReset}
                isDisabled={props.isBusy === true}
            />
        );
    }

    return (
        <ScreenFrame isScrollable={false} footer={footer}>
            <View style={STYLES.center}>
                <View style={STYLES.tile}>
                    <TiroMark size={76} />
                </View>
                <Text style={[TypeScale.TITLE, STYLES.centered]}>{title}</Text>
                <Text style={[TypeScale.SUBHEAD, STYLES.centered]}>{message}</Text>
                <Vault size={22} color={PaperInk.TEXT_MUTED} style={STYLES.icon} />
            </View>
            {props.error == null ? null : <Notice text={props.error} icon={CircleAlert} tone={Tone.Danger} />}
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 16 },
    centered: { textAlign: 'center' },
    confirmStack: { gap: 10 },
    icon: { marginTop: 8 },
    tile: {
        width: 96,
        height: 96,
        borderRadius: 24,
        backgroundColor: PaperInk.BRAND_GROUND,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 8,
    },
});
