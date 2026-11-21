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
                    Whisper free-decode benchmark (production decoding loop)
                </Text>
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 8 }}>
                    Transcribes the 27 podcast windows with the production WhisperEngine. Relaunch the app first for a fresh
                    process. Results are written next to the windows; read peak RSS and threads from adb afterwards.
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
                            {result.engineName} {result.engineVersion} — load {Math.round(result.loadMs)} ms
                            — [{result.encoderFileName} + {result.stateFileName}]
                        </Text>
                        <Text variant="bodySmall">
                            RTF {result.realTimeFactor.toFixed(3)} ({Math.round(result.wallMs)} ms / {Math.round(result.audioDurationMs)} ms
                            audio) — {result.nbLoopBreaks} loop break(s)
                        </Text>
                        {result.windows.map((window) => (
                            <Text key={window.windowNumber} variant="bodySmall" style={{ color: theme.colors.outline }}>
                                w{String(window.windowNumber).padStart(2, '0')}: {window.nbGeneratedTokens} tok,{' '}
                                {window.nbDecodeSteps} steps, RTF {window.realTimeFactor.toFixed(2)}, enc{' '}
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
