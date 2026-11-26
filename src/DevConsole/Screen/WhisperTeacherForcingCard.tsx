import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Text, useTheme } from 'react-native-paper';
import type { ExtendedTheme } from '@/theme/AppTheme';
import type { WhisperTeacherForcingResult } from '../Data/WhisperTeacherForcingResult';

interface Props {
    readonly isLoading: boolean;
    readonly status: string | null;
    readonly error: string | null;
    readonly result: WhisperTeacherForcingResult | null;
    readonly onRun: () => void;
}

export const WhisperTeacherForcingCard = ({ isLoading, status, error, result, onRun }: Props): React.JSX.Element => {
    const theme = useTheme<ExtendedTheme>();

    return (
        <Card>
            <Card.Content>
                <Text variant="titleSmall" style={{ marginBottom: 8 }}>
                    Whisper teacher-forcing benchmark (turbo .pte timings)
                </Text>
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 8 }}>
                    Replays the reference tokens of the 20 podcast segments through turbo_encode + turbo_state (pushed to
                    Documents), in both timestamps modes. The screen freezes during a mode: do not touch the device. Read
                    peak RSS and threads from adb afterwards.
                </Text>
                <Button mode="contained" onPress={onRun} loading={isLoading} disabled={isLoading}>
                    Run 20-segment benchmark
                </Button>
                {status != null && (
                    <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 8 }}>
                        Status: {status}
                    </Text>
                )}
                {error != null && (
                    <Text variant="bodySmall" style={{ color: theme.colors.error, marginTop: 4 }}>
                        {error}
                    </Text>
                )}
                {result != null && (
                    <View style={STYLES.results}>
                        <Text variant="bodySmall">
                            Load {Math.round(result.loadMs)} ms — encoder [{result.encoderBackends}] — state [
                            {result.stateBackends}]
                        </Text>
                        {result.modes.map((mode) => (
                            <View key={mode.timestampsMode} style={STYLES.modeBlock}>
                                <Text variant="bodySmall" style={{ fontWeight: 'bold' }}>
                                    {mode.timestampsMode}: RTF {mode.realTimeFactor.toFixed(3)} ({Math.round(mode.wallMs)} ms /{' '}
                                    {Math.round(mode.audioDurationMs)} ms audio)
                                </Text>
                                <Text variant="bodySmall">
                                    encode {mode.encodeStats.getSummary()} ms · fill {mode.crossKvFillStats.getSummary()} ms · step{' '}
                                    {mode.decodeStepStats.getSummary()} ms
                                </Text>
                                <Text variant="bodySmall">
                                    argmax vs reference: {mode.nbTokensMatched}/{mode.nbTokensChecked}
                                </Text>
                                {mode.segments.map((segment) => (
                                    <Text
                                        key={segment.segmentName}
                                        variant="bodySmall"
                                        style={{ color: theme.colors.outline }}
                                    >
                                        {segment.segmentName}: {segment.nbSegments} seg, {segment.nbDecodeSteps} steps,{' '}
                                        {segment.nbTokensMatched}/{segment.nbTokensChecked} matched
                                    </Text>
                                ))}
                            </View>
                        ))}
                    </View>
                )}
            </Card.Content>
        </Card>
    );
};

const STYLES = StyleSheet.create({
    modeBlock: {
        marginTop: 8,
    },
    results: {
        gap: 2,
        marginTop: 8,
    },
});
