import { observer } from '@legendapp/state/react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, IconButton, SegmentedButtons, Snackbar, Surface, Text, useTheme } from 'react-native-paper';
import { Container } from '@/Core/Container';
import type { ExtendedTheme } from '@/theme/AppTheme';
import type { E2eScenario } from '../E2e/E2eScenario';
import { AsrBenchmarkState } from '../State/AsrBenchmarkState';
import { E2eScenarioState } from '../State/E2eScenarioState';
import { FixtureIngestState } from '../State/FixtureIngestState';
import { SpectrogramBenchmarkState } from '../State/SpectrogramBenchmarkState';
import { SpectrogramParityState } from '../State/SpectrogramParityState';
import { TherapistEnrollmentState } from '../State/TherapistEnrollmentState';
import { VadPitchSmokeState } from '../State/VadPitchSmokeState';
import { WhisperFreeDecodeState } from '../State/WhisperFreeDecodeState';
import { WhisperTeacherForcingState } from '../State/WhisperTeacherForcingState';
import { AsrBenchmarkCard } from './AsrBenchmarkCard';
import { DevConsoleTab, DevConsoleTabKey } from './DevConsoleTab';
import { E2eScenarioCard } from './E2eScenarioCard';
import { ScannedAudioFilesCard } from './ScannedAudioFilesCard';
import { SourceDirectoryCard } from './SourceDirectoryCard';
import { SpectrogramBenchmarkCard } from './SpectrogramBenchmarkCard';
import { SpectrogramParityCard } from './SpectrogramParityCard';
import { TherapistEnrollmentCard } from './TherapistEnrollmentCard';
import { VadPitchSmokeCard } from './VadPitchSmokeCard';
import { WhisperFreeDecodeCard } from './WhisperFreeDecodeCard';
import { WhisperTeacherForcingCard } from './WhisperTeacherForcingCard';

export const DevConsoleScreen = observer((): React.JSX.Element => {
    const theme = useTheme<ExtendedTheme>();
    const router = useRouter();
    const fixtureIngest = Container.get(FixtureIngestState);
    const therapistEnrollment = Container.get(TherapistEnrollmentState);
    const asrBenchmark = Container.get(AsrBenchmarkState);
    const vadPitchSmoke = Container.get(VadPitchSmokeState);
    const spectrogramBenchmark = Container.get(SpectrogramBenchmarkState);
    const spectrogramParity = Container.get(SpectrogramParityState);
    const whisperTeacherForcing = Container.get(WhisperTeacherForcingState);
    const whisperFreeDecode = Container.get(WhisperFreeDecodeState);
    const e2eScenario = Container.get(E2eScenarioState);

    const ingest = fixtureIngest.state$.get();
    const enrollment = therapistEnrollment.state$.get();
    const asrSnapshot = asrBenchmark.state$.get();
    const smokeSnapshot = vadPitchSmoke.state$.get();
    const spectrogramSnapshot = spectrogramBenchmark.state$.get();
    const paritySnapshot = spectrogramParity.state$.get();
    const teacherForcingSnapshot = whisperTeacherForcing.state$.get();
    const freeDecodeSnapshot = whisperFreeDecode.state$.get();
    const e2eSnapshot = e2eScenario.state$.get();

    const searchParams = useLocalSearchParams<{ autorun?: string }>();
    const isAsrAutorun = searchParams.autorun === 'asr';
    const isSmokeAutorun = searchParams.autorun === '1' || searchParams.autorun === 'smoke';
    const [activeTabKey, setActiveTabKey] = React.useState<DevConsoleTabKey>(() =>
        isAsrAutorun || isSmokeAutorun ? DevConsoleTabKey.Benchmark : DevConsoleTabKey.Psy,
    );
    const notification =
        activeTabKey === DevConsoleTabKey.Psy ? enrollment.notification : ingest.notification;

    // Stable references: the autorun effects below depend on these callbacks.
    const runAsrBenchmark = React.useCallback((): void => {
        asrBenchmark.runWithFormValues().catch(() => undefined);
    }, [asrBenchmark]);

    const runVadPitchSmoke = React.useCallback((): void => {
        vadPitchSmoke.runWithFormValues().catch(() => undefined);
    }, [vadPitchSmoke]);

    React.useEffect(() => {
        if (isSmokeAutorun && !vadPitchSmoke.isLoading()) {
            runVadPitchSmoke();
        }
    }, [isSmokeAutorun, runVadPitchSmoke, vadPitchSmoke]);

    React.useEffect(() => {
        if (isAsrAutorun && !asrBenchmark.isLoading()) {
            runAsrBenchmark();
        }
    }, [isAsrAutorun, runAsrBenchmark, asrBenchmark]);

    const handleGoBack = (): void => router.back();
    const handleTabChange = (value: string): void => setActiveTabKey(value as DevConsoleTabKey);
    const handleDismissNotification = (): void => {
        fixtureIngest.dismissNotification();
        therapistEnrollment.dismissNotification();
    };

    const renderBenchmarkCards = (): React.JSX.Element => (
        <>
            <WhisperTeacherForcingCard
                isLoading={teacherForcingSnapshot.isLoading}
                status={teacherForcingSnapshot.status}
                error={teacherForcingSnapshot.error}
                result={teacherForcingSnapshot.result}
                onRun={() => {
                    whisperTeacherForcing.runWithDefaultFiles();
                }}
            />

            <WhisperFreeDecodeCard
                isLoading={freeDecodeSnapshot.isLoading}
                status={freeDecodeSnapshot.status}
                error={freeDecodeSnapshot.error}
                result={freeDecodeSnapshot.result}
                onRun={() => {
                    whisperFreeDecode.runWithDefaultFiles();
                }}
            />

            <AsrBenchmarkCard
                wavPath={asrBenchmark.wavPath$.get()}
                languageTag={asrBenchmark.languageTag$.get()}
                isLoading={asrSnapshot.isLoading}
                error={asrSnapshot.error}
                result={asrSnapshot.result}
                onWavPathChange={(path) => asrBenchmark.setWavPath(path)}
                onLanguageTagChange={(languageTag) => asrBenchmark.setLanguageTag(languageTag)}
                onRun={runAsrBenchmark}
            />

            <VadPitchSmokeCard
                voiceWavPath={vadPitchSmoke.voiceWavPath$.get()}
                isLoading={smokeSnapshot.isLoading}
                checks={smokeSnapshot.checks}
                verdict={smokeSnapshot.getVerdict()}
                error={smokeSnapshot.error}
                onWavPathChange={(path) => vadPitchSmoke.setVoiceWavPath(path)}
                onRun={runVadPitchSmoke}
            />

            <SpectrogramBenchmarkCard
                isLoading={spectrogramSnapshot.isLoading}
                results={spectrogramSnapshot.results}
                error={spectrogramSnapshot.error}
                onRun={() => {
                    spectrogramBenchmark.run().catch(() => undefined);
                }}
            />

            <SpectrogramParityCard
                wavPath={spectrogramParity.wavPath$.get()}
                filtersPath={spectrogramParity.filtersPath$.get()}
                isLoading={paritySnapshot.isLoading}
                result={paritySnapshot.result}
                error={paritySnapshot.error}
                onWavPathChange={(path) => spectrogramParity.setWavPath(path)}
                onFiltersPathChange={(path) => spectrogramParity.setFiltersPath(path)}
                onRun={() => {
                    spectrogramParity.run().catch(() => undefined);
                }}
            />
        </>
    );

    const renderIngestCards = (): React.JSX.Element => (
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

    return (
        <View style={[STYLES.container, { backgroundColor: theme.colors.background }]}>
            <Surface style={STYLES.header} elevation={1}>
                <View style={STYLES.headerRow}>
                    <IconButton icon="arrow-left" onPress={handleGoBack} />
                    <Text variant="titleLarge" style={STYLES.headerTitle}>
                        Dev Console
                    </Text>
                </View>
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                    {DevConsoleTab.getByKey(activeTabKey).description}
                </Text>
            </Surface>

            <View style={STYLES.tabs}>
                <SegmentedButtons
                    value={activeTabKey}
                    onValueChange={handleTabChange}
                    buttons={DevConsoleTab.ALL.map((tab) => ({ value: tab.key, label: tab.label }))}
                />
            </View>

            <ScrollView
                style={STYLES.content}
                contentContainerStyle={STYLES.contentContainer}
                keyboardShouldPersistTaps="handled"
            >
                {activeTabKey === DevConsoleTabKey.E2e && (
                    <E2eScenarioCard
                        isRunning={e2eScenario.isRunning()}
                        runningScenario={e2eSnapshot.runningScenario}
                        reports={e2eSnapshot.reports}
                        onRun={(scenario: E2eScenario) => {
                            e2eScenario.run(scenario);
                        }}
                    />
                )}

                {activeTabKey === DevConsoleTabKey.Psy && (
                    <TherapistEnrollmentCard
                        recordingPath={enrollment.recordingPath}
                        segmentStartInput={enrollment.segmentStartInput}
                        segmentEndInput={enrollment.segmentEndInput}
                        firstUnencryptedPath={fixtureIngest.getFirstUnencryptedPath()}
                        isFormValid={therapistEnrollment.isFormValid()}
                        isLoading={enrollment.isLoading}
                        onRecordingPathChange={(path) => therapistEnrollment.setRecordingPath(path)}
                        onPickFirstUnencrypted={() =>
                            therapistEnrollment.setRecordingPath(fixtureIngest.getFirstUnencryptedPath())
                        }
                        onSegmentStartChange={(input) => therapistEnrollment.setSegmentStartInput(input)}
                        onSegmentEndChange={(input) => therapistEnrollment.setSegmentEndInput(input)}
                        onEnroll={() => {
                            therapistEnrollment.enroll().catch(() => undefined);
                        }}
                    />
                )}

                {activeTabKey === DevConsoleTabKey.Benchmark && renderBenchmarkCards()}

                {activeTabKey === DevConsoleTabKey.Ingest && renderIngestCards()}
            </ScrollView>

            <Snackbar
                visible={notification != null}
                onDismiss={handleDismissNotification}
                duration={3000}
                action={{ label: 'Dismiss', onPress: handleDismissNotification }}
            >
                {notification?.message ?? ''}
            </Snackbar>
        </View>
    );
});

const STYLES = StyleSheet.create({
    container: {
        flex: 1,
    },
    content: {
        flex: 1,
    },
    contentContainer: {
        gap: 16,
        padding: 16,
        paddingBottom: 32,
    },
    emptyState: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 48,
    },
    header: {
        paddingHorizontal: 8,
        paddingTop: 8,
        paddingBottom: 12,
    },
    headerRow: {
        alignItems: 'center',
        flexDirection: 'row',
    },
    headerTitle: {
        flex: 1,
    },
    tabs: {
        paddingHorizontal: 16,
        paddingTop: 8,
    },
});
