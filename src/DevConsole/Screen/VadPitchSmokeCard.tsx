import { CircleAlert, Play } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, Notice, Panel, PillButton, Text } from '@/Components/Kit';
import { Metric } from '@/theme/Metric';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';
import type { SmokeCheck, SmokeCheckStatus } from '../Value/SmokeCheck';
import { DevConsoleField } from './DevConsoleField';
import { SmokeCheckList } from './SmokeCheckList';

interface Props {
    readonly voiceWavPath: string;
    readonly isLoading: boolean;
    readonly checks: readonly SmokeCheck[];
    readonly verdict: SmokeCheckStatus;
    readonly error: string | null;
    readonly onWavPathChange: (path: string) => void;
    readonly onRun: () => void;
}

export const VadPitchSmokeCard = ({
    voiceWavPath,
    isLoading,
    checks,
    verdict,
    error,
    onWavPathChange,
    onRun,
}: Props): React.JSX.Element => {
    return (
        <Panel>
            <Text style={TypeScale.HEADLINE}>VAD + Pitch smoke test</Text>
            <Text style={TypeScale.CAPTION}>
                Loads the real models (downloaded on first run) and checks them on known inputs: recorded speech and
                silence for VAD, 220/440/880 Hz tones and silence for Pitch
            </Text>
            <View style={STYLES.runRow}>
                <DevConsoleField
                    label="Voice .wav path (device Documents)"
                    value={voiceWavPath}
                    onChangeText={onWavPathChange}
                    style={STYLES.runInput}
                />
                <View style={STYLES.runInput}>
                    <PillButton
                        kind={ButtonKind.Primary}
                        label="Run"
                        onPress={onRun}
                        icon={Play}
                        isLoading={isLoading}
                        isDisabled={voiceWavPath.length === 0}
                        height={Metric.PILL_IN_CARD_HEIGHT}
                    />
                </View>
            </View>
            <SmokeCheckList verdict={verdict} checks={checks} />
            {error != null && <Notice text={error} icon={CircleAlert} tone={Tone.Danger} />}
        </Panel>
    );
};

const STYLES = StyleSheet.create({
    runInput: {
        flex: 1,
        justifyContent: 'center',
    },
    runRow: {
        alignItems: 'center',
        flexDirection: 'row',
        gap: 12,
    },
});
