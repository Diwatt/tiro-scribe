import { observer } from '@legendapp/state/react';
import type React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Text } from '@/Components/Kit';
import { Container } from '@/Core/Container';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';
import { FixtureIngestState } from '../State/FixtureIngestState';
import { ScannedAudioFilesCard } from './ScannedAudioFilesCard';
import { SourceDirectoryCard } from './SourceDirectoryCard';

export const IngestTab = observer(function IngestTab(): React.JSX.Element {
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
                    <Text style={STYLES.emptyTitle}>No audio files found in this directory.</Text>
                    <Text style={STYLES.emptyDetail}>Supported: .pcm, .wav, .aiff, .aif, .raw</Text>
                </View>
            )}

            {ingest.isLoading && ingest.files.length === 0 && (
                <View style={STYLES.emptyState}>
                    <ActivityIndicator size="large" color={PaperInk.PROGRESS} />
                </View>
            )}
        </>
    );
});

const STYLES = StyleSheet.create({
    emptyDetail: {
        ...TypeScale.FOOTNOTE,
        color: PaperInk.TEXT_SOFT,
        fontVariant: ['tabular-nums'],
        marginTop: 4,
    },
    emptyState: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 48,
    },
    emptyTitle: {
        ...TypeScale.BODY,
        color: PaperInk.TEXT_MUTED,
    },
});
