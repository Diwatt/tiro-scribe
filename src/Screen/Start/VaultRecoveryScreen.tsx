import { observer } from '@legendapp/state/react';
import { CircleAlert, Vault } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, Notice, PillButton, ScreenFrame, Text, TiroMark } from '@/Components/Kit';
import { Container } from '@/Core/Container';
import { useLocalization } from '@/Localization';
import { OrphanVaultResetState } from '@/State/Start/OrphanVaultResetState';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';

/**
 * Recovery screen for an orphaned vault (database without keyfile or the
 * reverse): explains the situation and proposes the explicit reset behind a
 * destructive confirmation — the boot never crashes on this state.
 */
export const VaultRecoveryScreen = observer(function VaultRecoveryScreen(): React.JSX.Element {
    const { LL } = useLocalization();
    const orphanVaultReset = Container.get(OrphanVaultResetState);
    const detail = orphanVaultReset.detail.get();
    const isAwaitingConfirmation = orphanVaultReset.isAwaitingResetConfirmation.get();

    const footer = isAwaitingConfirmation ? (
        <View style={STYLES.confirmStack}>
            <Notice text={LL.vaultRecovery.confirmBody()} icon={CircleAlert} tone={Tone.Danger} />
            <PillButton
                label={LL.vaultRecovery.confirmErase()}
                onPress={() => orphanVaultReset.resetVault()}
                isDisabled={orphanVaultReset.isBusy.get()}
            />
            <PillButton
                label={LL.vaultRecovery.confirmCancel()}
                kind={ButtonKind.Outline}
                onPress={() => orphanVaultReset.cancelReset()}
                isDisabled={orphanVaultReset.isBusy.get()}
            />
        </View>
    ) : (
        <PillButton
            label={LL.vaultRecovery.reset()}
            onPress={() => orphanVaultReset.proposeReset()}
            isDisabled={orphanVaultReset.isBusy.get()}
        />
    );

    return (
        <ScreenFrame isScrollable={false} footer={footer}>
            <View style={STYLES.center}>
                <View style={STYLES.tile}>
                    <TiroMark size={76} />
                </View>
                <Text style={[TypeScale.TITLE, STYLES.centered]}>{LL.vaultRecovery.title()}</Text>
                <Text style={[TypeScale.SUBHEAD, STYLES.centered]}>{LL.vaultRecovery.message()}</Text>
                <Vault size={22} color={PaperInk.TEXT_MUTED} style={STYLES.icon} />
            </View>
            {detail.length > 0 ? <Notice text={detail} icon={CircleAlert} tone={Tone.Danger} /> : null}
            {orphanVaultReset.error.get() != null ? (
                <Notice text={orphanVaultReset.error.get() ?? ''} icon={CircleAlert} tone={Tone.Danger} />
            ) : null}
        </ScreenFrame>
    );
});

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
