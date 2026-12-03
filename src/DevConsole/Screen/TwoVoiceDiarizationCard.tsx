import { CircleAlert, Play } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, Notice, Panel, PillButton, Text } from '@/Components/Kit';
import { Metric } from '@/theme/Metric';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';
import type { SmokeCheck, SmokeCheckStatus } from '../Data/SmokeCheck';
import { DevConsoleField } from './DevConsoleField';
import { SmokeCheckList } from './SmokeCheckList';

interface Props {
    readonly enrollmentStartMs: string;
    readonly enrollmentEndMs: string;
    readonly isLoading: boolean;
    readonly checks: readonly SmokeCheck[];
    readonly verdict: SmokeCheckStatus;
    readonly error: string | null;
    readonly onEnrollmentStartChange: (input: string) => void;
    readonly onEnrollmentEndChange: (input: string) => void;
    readonly onRun: () => void;
}

export const TwoVoiceDiarizationCard = ({
    enrollmentStartMs,
    enrollmentEndMs,
    isLoading,
    checks,
    verdict,
    error,
    onEnrollmentStartChange,
    onEnrollmentEndChange,
    onRun,
}: Props): React.JSX.Element => {
    return (
        <Panel>
            <Text style={TypeScale.HEADLINE}>Two-voice diarization bench</Text>
            <Text style={TypeScale.CAPTION}>
                Seeds the therapist from a known solo range of podcast_16k.wav (ten minutes of French dialog,
                average room), replays it through the synthetic microphone and reports the attribution facts.
                Requires the fixture and the speaker model pushed to Documents.
            </Text>
            <View style={STYLES.rangeRow}>
                <DevConsoleField
                    label="Solo therapist start (ms)"
                    value={enrollmentStartMs}
                    onChangeText={onEnrollmentStartChange}
                    keyboardType="numeric"
                    style={STYLES.rangeInput}
                />
                <DevConsoleField
                    label="Solo therapist end (ms)"
                    value={enrollmentEndMs}
                    onChangeText={onEnrollmentEndChange}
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
