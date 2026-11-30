import { Play } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Text, TextInput, useTheme } from 'react-native-paper';
import { ThemedIcon } from '@/Components';
import type { ExtendedTheme } from '@/theme/AppTheme';
import { type SmokeCheck, SmokeCheckStatus } from '../Data/SmokeCheck';

const PlayButtonIcon = ThemedIcon.create({ icon: Play, size: 18, colorToken: 'onPrimary' });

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
    const theme = useTheme<ExtendedTheme>();
    const verdictColor = verdict === SmokeCheckStatus.Passed ? theme.colors.primary : theme.colors.onSurfaceVariant;

    return (
        <Card>
            <Card.Content>
                <Text variant="titleSmall" style={{ marginBottom: 8 }}>
                    Speaker threshold calibration
                </Text>
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 8 }}>
                    Extracts chunked voice vectors from two known solo ranges of podcast_16k.wav and scores every chunk
                    against both profiles: the genuine and impostor distributions the 0.40 match and 0.38 patient
                    thresholds stand on. Requires the fixture and the speaker model pushed to Documents.
                </Text>
                <View style={STYLES.rangeRow}>
                    <TextInput
                        mode="outlined"
                        label="Therapist start (ms)"
                        value={therapistStartMs}
                        onChangeText={onTherapistStartChange}
                        keyboardType="numeric"
                        style={STYLES.rangeInput}
                    />
                    <TextInput
                        mode="outlined"
                        label="Therapist end (ms)"
                        value={therapistEndMs}
                        onChangeText={onTherapistEndChange}
                        keyboardType="numeric"
                        style={STYLES.rangeInput}
                    />
                </View>
                <View style={STYLES.rangeRow}>
                    <TextInput
                        mode="outlined"
                        label="Patient start (ms)"
                        value={patientStartMs}
                        onChangeText={onPatientStartChange}
                        keyboardType="numeric"
                        style={STYLES.rangeInput}
                    />
                    <TextInput
                        mode="outlined"
                        label="Patient end (ms)"
                        value={patientEndMs}
                        onChangeText={onPatientEndChange}
                        keyboardType="numeric"
                        style={STYLES.rangeInput}
                    />
                </View>
                <Button
                    mode="contained"
                    onPress={onRun}
                    loading={isLoading}
                    disabled={isLoading}
                    icon={PlayButtonIcon}
                    style={STYLES.runButton}
                >
                    Run
                </Button>
                <Text variant="titleSmall" style={{ color: verdictColor, marginTop: 4 }}>
                    Verdict: {verdict.toUpperCase()}
                </Text>
                <View style={STYLES.checkList}>
                    {checks.map((check) => (
                        <Text key={check.id} variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                            {`${check.status.toUpperCase()} · ${check.label}${check.summary.length > 0 ? ` — ${check.summary}` : ''}${check.failureReason != null ? ` — ${check.failureReason}` : ''}`}
                        </Text>
                    ))}
                </View>
                {error != null && (
                    <Text variant="bodySmall" style={{ color: theme.colors.error }}>
                        {error}
                    </Text>
                )}
            </Card.Content>
        </Card>
    );
};

const STYLES = StyleSheet.create({
    checkList: {
        gap: 4,
        marginTop: 8,
    },
    rangeInput: {
        flex: 1,
    },
    rangeRow: {
        flexDirection: 'row',
        gap: 12,
        marginBottom: 8,
    },
    runButton: {
        marginBottom: 8,
    },
});
