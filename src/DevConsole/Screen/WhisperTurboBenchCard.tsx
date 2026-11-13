import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Text, useTheme } from 'react-native-paper';
import type { ExtendedTheme } from '@/theme/AppTheme';
import type { WhisperTurboBenchmarkResult } from '../Data/WhisperTurboBenchmarkResult';

interface Props {
    readonly isLoading: boolean;
    readonly status: string | null;
    readonly error: string | null;
    readonly result: WhisperTurboBenchmarkResult | null;
    readonly onRun: () => void;
}

export const WhisperTurboBenchCard = ({ isLoading, status, error, result, onRun }: Props): React.JSX.Element => {
    const theme = useTheme<ExtendedTheme>();

    return (
        <Card>
            <Card.Content>
                <Text variant="titleSmall" style={{ marginBottom: 8 }}>
                    Whisper turbo bench (3.4 A: RNE timings, teacher-forced)
                </Text>
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 8 }}>
                    20 podcast windows through turbo_encode + turbo_state (.pte pushed in Documents), both modes. The
                    screen freezes while a mode runs: do not touch the device. Peak RSS and threads come from adb
                    afterwards.
                </Text>
                <Button mode="contained" onPress={onRun} loading={isLoading} disabled={isLoading}>
                    Run 20-window bench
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
                            Load {Math.round(result.loadLatencyMs)} ms — encoder [{result.encoderBackends}] — state [
                            {result.stateBackends}]
                        </Text>
                        {result.modes.map((mode) => (
                            <View key={mode.mode} style={STYLES.modeBlock}>
                                <Text variant="bodySmall" style={{ fontWeight: 'bold' }}>
                                    {mode.mode}: RTF {mode.rtf.toFixed(3)} ({Math.round(mode.totalDurationMs)} ms /{' '}
                                    {Math.round(mode.audioDurationMs)} ms audio)
                                </Text>
                                <Text variant="bodySmall">
                                    encode {FormatStats(mode.encodeStats)} ms · fill{' '}
                                    {FormatStats(mode.fillCrossKvStats)} ms · step {FormatStats(mode.decodeStepStats)}{' '}
                                    ms
                                </Text>
                                <Text variant="bodySmall">
                                    argmax vs reference: {mode.nbTokensMatched}/{mode.nbTokensChecked}
                                </Text>
                                {mode.windows.map((window) => (
                                    <Text
                                        key={window.windowName}
                                        variant="bodySmall"
                                        style={{ color: theme.colors.outline }}
                                    >
                                        {window.windowName}: {window.nbSegments} seg, {window.nbDecodeSteps} steps,{' '}
                                        {window.nbTokensMatched}/{window.nbTokensChecked} matched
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

const FormatStats = (stats: { nbSamples: number; medianMs: number; p90Ms: number }): string =>
    `${stats.medianMs.toFixed(1)}/${stats.p90Ms.toFixed(1)} (${stats.nbSamples})`;

const STYLES = StyleSheet.create({
    modeBlock: {
        marginTop: 8,
    },
    results: {
        gap: 2,
        marginTop: 8,
    },
});
