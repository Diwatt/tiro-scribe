import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Text, useTheme } from 'react-native-paper';
import type { ExtendedTheme } from '@/theme/AppTheme';
import type { WhisperFreeDecodeResult } from '../Data/WhisperFreeDecodeResult';

interface Props {
    readonly isLoading: boolean;
    readonly status: string | null;
    readonly error: string | null;
    readonly result: WhisperFreeDecodeResult | null;
    readonly onRun: () => void;
}

export const WhisperFreeDecodeCard = ({ isLoading, status, error, result, onRun }: Props): React.JSX.Element => {
    const theme = useTheme<ExtendedTheme>();

    return (
        <Card>
            <Card.Content>
                <Text variant="titleSmall" style={{ marginBottom: 8 }}>
                    Whisper free decode bench (T1: production loop, timestamps)
                </Text>
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 8 }}>
                    27 podcast windows through the production WhisperEngine (timestamps prompt, ratio-5 loop guard).
                    Fresh process expected: relaunch the app first. The archive lands next to the windows; peak RSS and
                    threads come from adb afterwards.
                </Text>
                <Button mode="contained" onPress={onRun} loading={isLoading} disabled={isLoading}>
                    Run 27-window free decode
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
                            {result.identityName} {result.identityVersion} — load {Math.round(result.loadLatencyMs)} ms
                            — [{result.encoderFile} + {result.stateFile}]
                        </Text>
                        <Text variant="bodySmall">
                            RTF {result.rtf.toFixed(3)} ({Math.round(result.wallMs)} ms / {Math.round(result.audioDurationMs)} ms
                            audio) — {result.nbLoopBreaks} loop break(s)
                        </Text>
                        {result.windows.map((window) => (
                            <Text key={window.window} variant="bodySmall" style={{ color: theme.colors.outline }}>
                                w{String(window.window).padStart(2, '0')}: {window.nbGeneratedTokens} tok,{' '}
                                {window.nbDecodeSteps} steps, RTF {window.rtf.toFixed(2)}, enc{' '}
                                {Math.round(window.encodeMs)} ms, dec {Math.round(window.decodeMs)} ms
                                {window.nbLoopBreaks > 0 ? `, loop@${window.loopBreakMs ?? '?'}ms` : ''}
                                {window.isTruncated ? ', truncated' : ''}
                            </Text>
                        ))}
                    </View>
                )}
            </Card.Content>
        </Card>
    );
};

const STYLES = StyleSheet.create({
    results: {
        gap: 2,
        marginTop: 8,
    },
});
