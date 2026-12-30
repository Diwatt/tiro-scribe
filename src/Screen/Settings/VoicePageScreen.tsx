import { Bluetooth, Check, CircleAlert, Mic } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';
import {
    GroupedList,
    LargeTitle,
    ListRow,
    NavigationBar,
    Notice,
    PillButton,
    ProgressBar,
    ScreenFrame,
    Text,
} from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import type { CalibrationStatus } from '@/ViewModel/Onboarding/CalibrationStatus';
import { CalibrationStatusView } from '@/ViewModel/Onboarding/Value/CalibrationStatusView';

interface Props {
    status: CalibrationStatus;
    speakerModelProgressLabel: string;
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
    const reading = CalibrationStatusView.of(LL, props.status);

    return (
        <ScreenFrame>
            <NavigationBar backLabel={LL.settingsHome.title()} onBack={props.onBack} />
            <LargeTitle title={LL.settingsHome.voice()} />
            <Text style={STYLES.detail}>{LL.voicePage.detail()}</Text>
            {props.isDone ? <Notice text={LL.voicePage.done()} icon={Check} tone={Tone.Accent} /> : null}
            {props.error ? <Notice text={props.error} icon={CircleAlert} /> : null}
            {props.isMicrophoneOnBluetooth ? (
                <Notice text={LL.onboarding.microphoneBluetoothWarning()} icon={Bluetooth} tone={Tone.Ochre} />
            ) : null}
            {reading.isPermissionRequired() || reading.isDownloading() ? (
                <GroupedList>
                    {reading.isPermissionRequired() ? (
                        <ListRow
                            title={LL.onboarding.grantPermission()}
                            detail={LL.onboarding.permissionRequired()}
                            leading={<Mic size={20} color={PaperInk.ACCENT} />}
                            onPress={props.onGrantPermission}
                        />
                    ) : null}
                    {reading.isDownloading() ? (
                        <ListRow
                            title={LL.download.speakerModel()}
                            detail={props.speakerModelProgressLabel}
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
            <PillButton
                label={reading.actionLabel}
                icon={Mic}
                onPress={props.onStart}
                isDisabled={!reading.isStartEnabled()}
            />
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    detail: { fontSize: 15, lineHeight: 21, color: PaperInk.TEXT_MUTED, paddingHorizontal: 4 },
});
