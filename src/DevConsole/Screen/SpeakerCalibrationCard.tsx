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
    readonly therapistStartMs: string;
    readonly therapistEndMs: string;
    readonly patientStartMs: string;
    readonly patientEndMs: string;
    readonly isLoading: boolean;
    readonly checks: readonly SmokeCheck[];
    readonly verdict: SmokeCheckStatus;
    readonly error: string | null;
    readonly onTherapistStartChange: (input: string) => void;
    readonly onTherapistEndChange: (input: string) => void;
    readonly onPatientStartChange: (input: string) => void;
    readonly onPatientEndChange: (input: string) => void;
    readonly onRun: () => void;
}

export const SpeakerCalibrationCard = ({
    therapistStartMs,
    therapistEndMs,
    patientStartMs,
    patientEndMs,
    isLoading,
    checks,
    verdict,
    error,
    onTherapistStartChange,
    onTherapistEndChange,
    onPatientStartChange,
    onPatientEndChange,
    onRun,
}: Props): React.JSX.Element => {
    return (
        <Panel>
            <Text style={TypeScale.HEADLINE}>Speaker threshold calibration</Text>
            <Text style={TypeScale.CAPTION}>
                Extracts chunked voice vectors from two known solo ranges of podcast_16k.wav and scores every chunk
                against both profiles: the genuine and impostor distributions behind the 0.75 therapist naming floor.
                Requires the fixture and the speaker model pushed to Documents.
            </Text>
            <View style={STYLES.rangeRow}>
                <DevConsoleField
                    label="Therapist start (ms)"
                    value={therapistStartMs}
                    onChangeText={onTherapistStartChange}
                    keyboardType="numeric"
                    style={STYLES.rangeInput}
                />
                <DevConsoleField
                    label="Therapist end (ms)"
                    value={therapistEndMs}
                    onChangeText={onTherapistEndChange}
                    keyboardType="numeric"
                    style={STYLES.rangeInput}
                />
            </View>
            <View style={STYLES.rangeRow}>
                <DevConsoleField
                    label="Patient start (ms)"
                    value={patientStartMs}
                    onChangeText={onPatientStartChange}
                    keyboardType="numeric"
                    style={STYLES.rangeInput}
                />
                <DevConsoleField
                    label="Patient end (ms)"
                    value={patientEndMs}
                    onChangeText={onPatientEndChange}
                    keyboardType="numeric"
                    style={STYLES.rangeInput}
                />
            </View>
            <PillButton
                kind={ButtonKind.Primary}
                label="Run"
                onPress={onRun}
                icon={Play}
                isLoading={isLoading}
                height={Metric.PILL_IN_CARD_HEIGHT}
            />
            <SmokeCheckList verdict={verdict} checks={checks} />
            {error != null && <Notice text={error} icon={CircleAlert} tone={Tone.Danger} />}
        </Panel>
    );
};

const STYLES = StyleSheet.create({
    rangeInput: {
        flex: 1,
    },
    rangeRow: {
        flexDirection: 'row',
        gap: 12,
    },
});
