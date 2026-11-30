import { Check, CircleAlert, Mic } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, Text } from 'react-native';
import { GroupedList, LargeTitle, ListRow, NavigationBar, Notice, PillButton, ProgressBar, ScreenFrame } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { CalibrationStatus } from '@/State/Onboarding/CalibrationStatus';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';

interface Props {
    status: CalibrationStatus;
    speakerModelProgress: number;
    isDone: boolean;
    error?: string;
    onStart?: () => void;
    onGrantPermission?: () => void;
    onBack?: () => void;
}

/** Settings voice page: re-capture the therapist's voice to replace the stored biocode. */
export function VoicePageScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const isRecording = props.status === CalibrationStatus.Recording;
    const isWaiting = props.status === CalibrationStatus.Downloading || props.status === CalibrationStatus.Processing;
    const needsPermission = props.status === CalibrationStatus.NeedsPermission;

    return (
        <ScreenFrame>
            <NavigationBar backLabel={LL.settingsHome.title()} onBack={props.onBack} />
            <LargeTitle title={LL.settingsHome.voice()} />
            <Text style={STYLES.detail}>{LL.voicePage.detail()}</Text>
            {props.isDone ? (
                <Notice text={LL.voicePage.done()} icon={Check} tone={Tone.Accent} />
            ) : null}
            {props.error ? <Notice text={props.error} icon={CircleAlert} /> : null}
            <GroupedList>
                {needsPermission ? (
                    <ListRow
                        title={LL.onboarding.grantPermission()}
                        detail={LL.onboarding.permissionRequired()}
                        leading={<Mic size={20} color={PaperInk.ACCENT} />}
                        onPress={props.onGrantPermission}
                    />
                ) : null}
                {props.status === CalibrationStatus.Downloading ? (
                    <ListRow
                        title={LL.download.speakerModel()}
                        detail={`${Math.round(props.speakerModelProgress)} %`}
                        trailing={
                            <ProgressBar progress={props.speakerModelProgress} label={LL.download.speakerModel()} />
                        }
                    />
                ) : null}
            </GroupedList>
            <PillButton
                label={
                    isRecording
                        ? LL.onboarding.voiceRecording()
                        : isWaiting
                          ? LL.onboarding.voiceProcessing()
                          : LL.onboarding.startCalibration()
                }
                icon={Mic}
                onPress={props.onStart}
                isDisabled={props.status !== CalibrationStatus.Ready}
            />
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    detail: { fontSize: 15, lineHeight: 21, color: PaperInk.TEXT_MUTED, paddingHorizontal: 8, marginBottom: 14 },
});
