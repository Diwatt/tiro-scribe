import { Bluetooth, CircleAlert, Lock, Mic, Square } from 'lucide-react-native';
import type React from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Notice, Panel, PillButton, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { FontFamily } from '@/theme/FontFamily';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import type { CalibrationStatus } from '@/ViewModel/Onboarding/CalibrationStatus';
import { CalibrationStatusView } from '@/ViewModel/Onboarding/Value/CalibrationStatusView';
import { OnboardingStepFrame } from './OnboardingStepFrame';

interface Props {
    step: number;
    total: number;
    status: CalibrationStatus;
    error?: string;
    isMicrophoneOnBluetooth: boolean;
    onStart?: () => void;
    onGrantPermission?: () => void;
    onBack?: () => void;
    children?: ReactNode;
}

/** The round record button: the icon tells the calibration phase. */
function RecordButton({
    reading,
    onStart,
}: {
    reading: CalibrationStatusView;
    onStart?: () => void;
}): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <Pressable
            onPress={onStart}
            disabled={!reading.isStartEnabled()}
            accessibilityRole="button"
            accessibilityLabel={LL.onboarding.startCalibration()}
            style={[STYLES.record, !reading.isStartEnabled() && !reading.isRecording() && STYLES.dimmed]}
        >
            {reading.isWaiting() ? (
                <ActivityIndicator color={PaperInk.WHITE} />
            ) : reading.isRecording() ? (
                <Square size={22} color={PaperInk.WHITE} fill={PaperInk.WHITE} />
            ) : (
                <Mic size={26} color={PaperInk.WHITE} strokeWidth={2.2} />
            )}
        </Pressable>
    );
}

/** The one-line status under the record button, worded by the calibration phase. */
function StatusText({ label }: { label: string }): React.JSX.Element {
    return <Text style={STYLES.status}>{label}</Text>;
}

/** Onboarding voice step: read a passage aloud so Tiro learns the therapist's voice print. */
export function VoiceStepScreen({
    step,
    total,
    status,
    error,
    isMicrophoneOnBluetooth,
    onStart,
    onGrantPermission,
    onBack,
    children,
}: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const reading = CalibrationStatusView.of(LL, status);

    return (
        <OnboardingStepFrame
            step={step}
            total={total}
            overline={LL.voiceStep.step({ current: step })}
            title={LL.voiceStep.title()}
            subtitle={LL.voiceStep.subtitle()}
            onBack={onBack}
            footer={
                <View style={STYLES.footer}>
                    {reading.isPermissionRequired() ? (
                        <PillButton label={LL.onboarding.grantPermission()} icon={Mic} onPress={onGrantPermission} />
                    ) : (
                        <RecordButton reading={reading} onStart={onStart} />
                    )}
                    <StatusText label={reading.statusLabel} />
                    <View style={STYLES.privacy}>
                        <Lock size={13} color={PaperInk.TEXT_MUTED} strokeWidth={2.4} />
                        <Text style={STYLES.privacyText}>{LL.voiceStep.footnote()}</Text>
                    </View>
                </View>
            }
        >
            <Panel>
                <Text style={STYLES.passage}>{LL.voiceStep.passage()}</Text>
            </Panel>
            {isMicrophoneOnBluetooth ? (
                <Notice text={LL.onboarding.microphoneBluetoothWarning()} icon={Bluetooth} tone={Tone.Ochre} />
            ) : null}
            {children}
            {error ? <Notice text={error} icon={CircleAlert} tone={Tone.Danger} /> : null}
        </OnboardingStepFrame>
    );
}

const STYLES = StyleSheet.create({
    dimmed: { opacity: 0.5 },
    footer: { alignItems: 'center', gap: 12 },
    passage: { fontSize: 23, lineHeight: 33, fontFamily: FontFamily.READING, color: PaperInk.TEXT_READING },
    privacy: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    privacyText: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    record: {
        width: 76,
        height: 76,
        borderRadius: 38,
        backgroundColor: PaperInk.INK,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 5,
        borderColor: PaperInk.TRACK,
    },
    status: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT, textAlign: 'center' },
});
