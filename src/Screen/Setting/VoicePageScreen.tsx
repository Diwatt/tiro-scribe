import { Bluetooth, Check, CircleAlert, Mic } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';
import { GroupedList, LargeTitle, ListRow, NavigationBar, Notice, PillButton, ProgressBar, ScreenFrame, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { CalibrationStatus } from '@/State/Onboarding/CalibrationStatus';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';

interface Props {
    status: CalibrationStatus;
    speakerModelProgress: number;
    speakerModelProgressRatio: number;
    isDone: boolean;
    isMicrophoneOnBluetooth: boolean;
    error?: string;
    onStart?: () => void;
    onGrantPermission?: () => void;
    onBack?: () => void;
}

/** Settings voice page: re-capture the therapist's voice to replace the stored biocode. */
export function VoicePageScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const needsPermission = props.status === CalibrationStatus.NeedsPermission;
    const isDownloading = props.status === CalibrationStatus.Downloading;
    const isTapEnabled =
        props.status === CalibrationStatus.Ready || props.status === CalibrationStatus.AwaitingFarCapture;

    let buttonLabel = LL.onboarding.startCalibration();
    switch (props.status) {
        case CalibrationStatus.AwaitingFarCapture:
            buttonLabel = LL.onboarding.voiceMoveAwayNow();
            break;
        case CalibrationStatus.RecordingFar:
            buttonLabel = LL.onboarding.voiceRecordingFar();
            break;
        case CalibrationStatus.RecordingClose:
            buttonLabel = LL.onboarding.voiceRecording();
            break;
        case CalibrationStatus.Downloading:
        case CalibrationStatus.Processing:
            buttonLabel = LL.onboarding.voiceProcessing();
            break;
        default:
            break;
    }

    return (
        <ScreenFrame>
            <NavigationBar backLabel={LL.settingsHome.title()} onBack={props.onBack} />
            <LargeTitle title={LL.settingsHome.voice()} />
            <Text style={STYLES.detail}>{LL.voicePage.detail()}</Text>
            {props.isDone ? (
                <Notice text={LL.voicePage.done()} icon={Check} tone={Tone.Accent} />
            ) : null}
            {props.error ? <Notice text={props.error} icon={CircleAlert} /> : null}
            {props.isMicrophoneOnBluetooth ? (
                <Notice text={LL.onboarding.microphoneBluetoothWarning()} icon={Bluetooth} tone={Tone.Ochre} />
            ) : null}
            {needsPermission || isDownloading ? (
                <GroupedList>
                    {needsPermission ? (
                        <ListRow
                            title={LL.onboarding.grantPermission()}
                            detail={LL.onboarding.permissionRequired()}
                            leading={<Mic size={20} color={PaperInk.ACCENT} />}
                            onPress={props.onGrantPermission}
                        />
                    ) : null}
                    {isDownloading ? (
                        <ListRow
                            title={LL.download.speakerModel()}
                            detail={`${Math.round(props.speakerModelProgress)} %`}
                            trailing={
                                <ProgressBar
                                    progress={props.speakerModelProgressRatio}
                                    label={LL.download.speakerModel()}
                                />
                            }
                        />
                    ) : null}
                </GroupedList>
            ) : null}
            <PillButton label={buttonLabel} icon={Mic} onPress={props.onStart} isDisabled={!isTapEnabled} />
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    detail: { fontSize: 15, lineHeight: 21, color: PaperInk.TEXT_MUTED, paddingHorizontal: 4 },
});
