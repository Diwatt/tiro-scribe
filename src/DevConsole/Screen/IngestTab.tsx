import { observer } from '@legendapp/state/react';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ActivityIndicator, Text, useTheme } from 'react-native-paper';
import { Container } from '@/Core/Container';
import type { ExtendedTheme } from '@/theme/AppTheme';
import { FixtureIngestState } from '../State/FixtureIngestState';
import { ScannedAudioFilesCard } from './ScannedAudioFilesCard';
import { SourceDirectoryCard } from './SourceDirectoryCard';

export const IngestTab = observer(function IngestTab(): React.JSX.Element {
    const theme = useTheme<ExtendedTheme>();
    const fixtureIngest = Container.get(FixtureIngestState);
    const ingest = fixtureIngest.state$.get();

    return (
        <>
            <SourceDirectoryCard
                directory={ingest.sourceDirectory}
                isLoading={ingest.isLoading}
                hasFiles={ingest.files.length > 0}
                onDirectoryChange={(directory) => fixtureIngest.setSourceDirectory(directory)}
                onScan={() => {
                    fixtureIngest.scanSourceDirectory();
                }}
                onEncryptAll={() => {
                    fixtureIngest.encryptAllUnencrypted().catch(() => undefined);
                }}
            />

            {ingest.files.length > 0 && (
                <ScannedAudioFilesCard
                    files={ingest.files}
                    isLoading={ingest.isLoading}
                    onSeedEncounter={(encryptedPath, durationMs) => {
                        fixtureIngest.seedEncounter(encryptedPath, durationMs).catch(() => undefined);
                    }}
                    onEncryptFile={(sourcePath) => {
                        fixtureIngest.encryptFile(sourcePath).catch(() => undefined);
                    }}
                />
            )}

            {ingest.files.length === 0 && !ingest.isLoading && ingest.sourceDirectory.length > 0 && (
                <View style={STYLES.emptyState}>
                    <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
                        No audio files found in this directory.
                    </Text>
                    <Text variant="bodySmall" style={{ color: theme.colors.outline, marginTop: 4 }}>
                        Supported: .pcm, .wav, .aiff, .aif, .raw
                    </Text>
                </View>
            )}

            {ingest.isLoading && ingest.files.length === 0 && (
                <View style={STYLES.emptyState}>
                    <ActivityIndicator size="large" />
                </View>
            )}
        </>
    );
});

const STYLES = StyleSheet.create({
    emptyState: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 48,
    },
});
