import { Play } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Text, TextInput, useTheme } from 'react-native-paper';
import { ThemedIcon } from '@/Components';
import type { ExtendedTheme } from '@/theme/AppTheme';
import { type SmokeCheck, SmokeCheckStatus } from '../Data/SmokeCheck';

const PlayButtonIcon = ThemedIcon.create({ icon: Play, size: 18, colorToken: 'onPrimary' });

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
    const theme = useTheme<ExtendedTheme>();
    const verdictColor = verdict === SmokeCheckStatus.Passed ? theme.colors.primary : theme.colors.onSurfaceVariant;

    return (
        <Card>
            <Card.Content>
                <Text variant="titleSmall" style={{ marginBottom: 8 }}>
                    Two-voice diarization bench
                </Text>
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 8 }}>
                    Seeds the therapist from a known solo range of podcast_16k.wav (ten minutes of French dialog,
                    average room), replays it through the synthetic microphone and reports the attribution facts.
                    Requires the fixture and the speaker model pushed to Documents.
                </Text>
                <View style={STYLES.rangeRow}>
                    <TextInput
                        mode="outlined"
                        label="Solo therapist start (ms)"
                        value={enrollmentStartMs}
                        onChangeText={onEnrollmentStartChange}
                        keyboardType="numeric"
                        style={STYLES.rangeInput}
                    />
                    <TextInput
                        mode="outlined"
                        label="Solo therapist end (ms)"
                        value={enrollmentEndMs}
                        onChangeText={onEnrollmentEndChange}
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
