import { Play } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Text, useTheme } from 'react-native-paper';
import { ThemedIcon } from '@/Components';
import type { ExtendedTheme } from '@/theme/AppTheme';
import type { SpectrogramBenchmarkResult } from '../Data/SpectrogramBenchmarkResult';

const RunButtonIcon = ThemedIcon.create({ icon: Play, size: 18, colorToken: 'onPrimary' });

interface Props {
    readonly isLoading: boolean;
    readonly results: readonly SpectrogramBenchmarkResult[];
    readonly error: string | null;
    readonly onRun: () => void;
}

export const SpectrogramBenchmarkCard = ({ isLoading, results, error, onRun }: Props): React.JSX.Element => {
    const theme = useTheme<ExtendedTheme>();

    const renderResult = (result: SpectrogramBenchmarkResult): React.JSX.Element => (
        <View key={result.label} style={STYLES.resultRow}>
            <Text variant="bodyMedium">{result.label}</Text>
            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                {`${Math.round(result.computeMs)} ms for ${(result.audioDurationMs / 1000).toFixed(1)} s of audio — RTF ${result.realTimeFactor.toFixed(4)}`}
            </Text>
        </View>
    );

    return (
        <Card>
            <Card.Content>
                <Text variant="titleSmall" style={{ marginBottom: 8 }}>
                    Spectrogram benchmark (JS log-mel)
                </Text>
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 8 }}>
                    Wall-clock cost of the JS log-mel on a synthetic 16 kHz tone. Keep it in JS while its RTF stays small next
                    to the ASR RTF (~0.03); move it to native otherwise
                </Text>
                <Button
                    mode="contained"
                    onPress={onRun}
                    loading={isLoading}
                    disabled={isLoading}
                    icon={RunButtonIcon}
                    style={STYLES.runButton}
                >
                    Run benchmark
                </Button>
                {results.length > 0 && <View style={STYLES.resultList}>{results.map(renderResult)}</View>}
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
    resultList: {
        gap: 8,
        marginTop: 12,
    },
    resultRow: {
        gap: 2,
    },
    runButton: {
        alignSelf: 'flex-start',
    },
});
