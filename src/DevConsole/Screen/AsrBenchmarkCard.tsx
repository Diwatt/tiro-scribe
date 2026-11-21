import { Mic } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Text, TextInput, useTheme } from 'react-native-paper';
import { ThemedIcon } from '@/Components';
import type { ExtendedTheme } from '@/theme/AppTheme';
import type { AsrBenchmarkResult } from '../Data/AsrBenchmarkResult';

const MicButtonIcon = ThemedIcon.create({ icon: Mic, size: 18, colorToken: 'onPrimary' });

interface Props {
    readonly wavPath: string;
    readonly languageTag: string;
    readonly isLoading: boolean;
    readonly error: string | null;
    readonly result: AsrBenchmarkResult | null;
    readonly onWavPathChange: (path: string) => void;
    readonly onLanguageTagChange: (languageTag: string) => void;
    readonly onRun: () => void;
}

export const AsrBenchmarkCard = ({
    wavPath,
    languageTag,
    isLoading,
    error,
    result,
    onWavPathChange,
    onLanguageTagChange,
    onRun,
}: Props): React.JSX.Element => {
    const theme = useTheme<ExtendedTheme>();

    return (
        <Card>
            <Card.Content>
                <Text variant="titleSmall" style={{ marginBottom: 8 }}>
                    ASR benchmark (Parakeet-TDT)
                </Text>
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 8 }}>
                    Times model load and transcription of an unencrypted 16 kHz mono WAV (model downloaded on first run)
                </Text>
                <TextInput
                    mode="outlined"
                    label=".wav path (device Documents)"
                    value={wavPath}
                    onChangeText={onWavPathChange}
                    style={{ marginBottom: 12 }}
                />
                <View style={STYLES.inputRow}>
                    <TextInput
                        mode="outlined"
                        label="Language"
                        value={languageTag}
                        onChangeText={onLanguageTagChange}
                        style={STYLES.rowItem}
                    />
                    <Button
                        mode="contained"
                        onPress={onRun}
                        loading={isLoading}
                        disabled={isLoading || wavPath.length === 0 || languageTag.length === 0}
                        icon={MicButtonIcon}
                        style={STYLES.rowItem}
                    >
                        Transcribe
                    </Button>
                </View>
                {error != null && (
                    <Text variant="bodySmall" style={{ color: theme.colors.error }}>
                        {error}
                    </Text>
                )}
                {result != null && (
                    <View style={STYLES.results}>
                        <Text variant="bodySmall">
                            Load {result.loadMs} ms, transcribe {result.transcribeMs} ms for{' '}
                            {result.audioDurationMs} ms audio (RTF {result.realTimeFactor.toFixed(3)})
                        </Text>
                        <Text variant="bodyMedium">{result.transcript}</Text>
                    </View>
                )}
            </Card.Content>
        </Card>
    );
};

const STYLES = StyleSheet.create({
    results: {
        gap: 4,
        marginTop: 8,
    },
    rowItem: {
        flex: 1,
    },
    inputRow: {
        flexDirection: 'row',
        gap: 12,
        marginBottom: 12,
    },
});
