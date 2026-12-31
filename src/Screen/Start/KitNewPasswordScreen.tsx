import { Check, CircleAlert } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { LargeTitle, NavigationBar, Notice, PillButton, ProgressBar, ScreenFrame, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { KitPasswordResult } from '@/ViewModel/Start/KitRecovery/Value/KitPasswordResult';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';
import { KitNewPasswordField } from './KitNewPasswordField';

interface Props {
    password: string;
    confirmation: string;
    strength: number;
    strengthLabel: string;
    result: KitPasswordResult;
    validationError?: string | null;
    onPasswordChange?: (value: string) => void;
    onConfirmationChange?: (value: string) => void;
    onSubmit?: () => void;
    onBack?: () => void;
}

/** New master password after an accepted kit code: same rules and gauge as vault
 * creation, with the save-failure state keeping the sessions and kit intact. */
export function KitNewPasswordScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const isSaving = props.result === KitPasswordResult.Saving;

    if (props.result === KitPasswordResult.Failed) {
        return (
            <ScreenFrame
                isScrollable={false}
                footer={<PillButton label={LL.shell.retry()} onPress={props.onSubmit} />}
            >
                <View style={STYLES.center}>
                    <View style={STYLES.tile}>
                        <CircleAlert size={30} color={PaperInk.DANGER_INK} strokeWidth={2} />
                    </View>
                    <Text style={[TypeScale.TITLE, STYLES.centered]} accessibilityRole="header">
                        {LL.kitRecovery.passwordNotSavedTitle()}
                    </Text>
                    <Text style={[TypeScale.SUBHEAD, STYLES.centered]}>
                        {LL.kitRecovery.passwordNotSavedBody()}
                    </Text>
                </View>
            </ScreenFrame>
        );
    }

    return (
        <ScreenFrame
            footer={
                <PillButton
                    label={LL.kitRecovery.saveAndOpen()}
                    onPress={props.onSubmit}
                    isLoading={isSaving}
                    isDisabled={isSaving}
                />
            }
        >
            <NavigationBar backLabel={LL.kitRecovery.backToCode()} onBack={isSaving ? undefined : props.onBack} />
            <LargeTitle
                title={LL.kitRecovery.newPasswordTitle()}
                subtitle={LL.kitRecovery.newPasswordSubtitle()}
                isCompact
            />
            <Notice text={LL.kitRecovery.codeAccepted()} icon={Check} tone={Tone.Progress} />
            <View style={STYLES.form}>
                <KitNewPasswordField
                    label={LL.kitRecovery.newPasswordLabel()}
                    value={props.password}
                    isEditable={!isSaving}
                    hasLine
                    onChange={props.onPasswordChange}
                />
                <KitNewPasswordField
                    label={LL.kitRecovery.confirmationLabel()}
                    value={props.confirmation}
                    isEditable={!isSaving}
                    onChange={props.onConfirmationChange}
                />
            </View>
            <View style={STYLES.strength}>
                <ProgressBar progress={props.strength} height={4} label={props.strengthLabel} />
                {props.strengthLabel ? <Text style={STYLES.strengthText}>{props.strengthLabel}</Text> : null}
            </View>
            {props.validationError == null ? null : (
                <Notice text={props.validationError} icon={CircleAlert} tone={Tone.Danger} />
            )}
            <Text style={TypeScale.CAPTION}>{LL.kitRecovery.kitStaysValid()}</Text>
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 16 },
    centered: { textAlign: 'center' },
    form: {
        backgroundColor: PaperInk.CARD,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        borderRadius: Metric.RADIUS_CARD,
    },
    strength: { gap: 6, paddingHorizontal: 4 },
    strengthText: { fontSize: 13, fontWeight: '600', color: PaperInk.INK },
    tile: {
        width: 64,
        height: 64,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 20,
        backgroundColor: PaperInk.DANGER_SOFT,
    },
});
