import { CircleAlert } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Notice, PillButton, ScreenFrame, Text, TiroMark } from '@/Components';
import { useLocalization } from '@/Localization';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import { Typeface } from '@/theme/Typeface';
import { TypeScale } from '@/theme/TypeScale';

interface Props {
    isPasswordFieldVisible: boolean;
    isBiometricPrimary: boolean;
    primaryLabel: string;
    hasPasswordLink: boolean;
    password: string;
    error?: string | null;
    isRecoveryOffered?: boolean;
    isBusy?: boolean;
    onPasswordChange?: (value: string) => void;
    onSubmit?: () => void;
    onBiometric?: () => void;
    onRevealPassword?: () => void;
    onForgotPassword?: () => void;
    onOpenRecovery?: () => void;
}

/**
 * Auth-gated boot screen: the database stays locked until a keyfile slot
 * (master password, or biometry when enrolled) yields the database key.
 * Biometry leads when enrolled; the master password sits behind its link.
 */
export function UnlockScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();

    const footer = props.isBiometricPrimary ? (
        <>
            <PillButton label={props.primaryLabel} onPress={props.onBiometric} isDisabled={props.isBusy} />
            {props.hasPasswordLink ? (
                <Pressable
                    onPress={props.onRevealPassword}
                    accessibilityRole="button"
                    style={STYLES.link}
                >
                    <Text style={STYLES.linkText}>{LL.unlock.password()}</Text>
                </Pressable>
            ) : null}
        </>
    ) : (
        <PillButton label={props.primaryLabel} onPress={props.onSubmit} isDisabled={props.isBusy} />
    );

    return (
        <ScreenFrame isScrollable={false} footer={footer}>
            <View style={STYLES.center}>
                <View style={STYLES.tile}>
                    <TiroMark size={76} />
                </View>
                <Text style={[TypeScale.TITLE, STYLES.centered]}>{LL.unlock.title()}</Text>
                <Text style={[TypeScale.SUBHEAD, STYLES.centered]}>{LL.unlock.subtitle()}</Text>
            </View>
            {props.isPasswordFieldVisible ? (
                <>
                    <View style={STYLES.form}>
                        <Text style={STYLES.fieldLabel}>{LL.unlockVault.masterPassword()}</Text>
                        <TextInput
                            value={props.password}
                            onChangeText={props.onPasswordChange}
                            secureTextEntry
                            autoCapitalize="none"
                            accessibilityLabel={LL.unlockVault.masterPassword()}
                            style={Typeface.resolve(STYLES.input)}
                            onSubmitEditing={props.onSubmit}
                        />
                    </View>
                    <Pressable
                        onPress={props.onForgotPassword}
                        accessibilityRole="button"
                        style={STYLES.link}
                    >
                        <Text style={STYLES.linkText}>{LL.unlockVault.forgotPassword()}</Text>
                    </Pressable>
                </>
            ) : null}
            {props.error == null ? null : <Notice text={props.error} icon={CircleAlert} tone={Tone.Danger} />}
            {props.isRecoveryOffered === true ? (
                <Pressable
                    onPress={props.onOpenRecovery}
                    accessibilityRole="button"
                    style={STYLES.recovery}
                >
                    <Text style={STYLES.recoveryText}>{LL.unlockVault.openVaultRecovery()}</Text>
                </Pressable>
            ) : null}
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 16 },
    centered: { textAlign: 'center' },
    fieldLabel: { fontSize: 12, fontWeight: '600', color: PaperInk.TEXT_MUTED },
    form: {
        backgroundColor: PaperInk.CARD,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        borderRadius: Metric.RADIUS_CARD,
        paddingHorizontal: Metric.GUTTER,
        paddingVertical: 10,
        gap: 2,
    },
    input: { fontSize: 17, color: PaperInk.TEXT, paddingVertical: 4 },
    link: { paddingVertical: 6 },
    linkText: { textAlign: 'center', fontSize: 16, fontWeight: '500', color: PaperInk.ACCENT },
    recovery: { paddingVertical: 6 },
    recoveryText: {
        fontSize: 13,
        fontWeight: '600',
        color: PaperInk.OCHRE_INK,
        textDecorationLine: 'underline',
        textAlign: 'center',
    },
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
