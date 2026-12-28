/**
 * Encounter screen – the fiche for one encounter; param: id.
 */

import { observer } from '@legendapp/state/react';
import { useLocalSearchParams } from 'expo-router';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { useLocalization } from '@/Localization';
import { EncounterProcessingStatusKind, type ProsodyMeasureKind } from '@/Pipeline';
import { EncounterScreenFormatter, EncounterTab, VoiceHistoryFormatter, VoiceReadingBuilder } from '@/ViewData';
import { EncounterScreen } from '@/Screen/Encounter/Detail/EncounterScreen';
import { LoadFailureScreen } from '@/Screen/LoadFailureScreen';
import { EncounterScreenState } from '@/State/Encounter/EncounterScreenState';
import { PaperInk } from '@/theme/PaperInk';

function EncounterRoute(): React.JSX.Element {
    const { LL } = useLocalization();
    const { id } = useLocalSearchParams<{ id?: string }>();
    const state = Container.get(EncounterScreenState);
    const display = Container.get(EncounterScreenFormatter);
    const voiceHistoryFormatter = Container.get(VoiceHistoryFormatter);
    const voiceReadingBuilder = Container.get(VoiceReadingBuilder);
    const snapshot = state.snapshot$.get();
    const [selectedTab, setSelectedTab] = useState<EncounterTab>(EncounterTab.Transcript);
    const [selectedVoiceKind, setSelectedVoiceKind] = useState<ProsodyMeasureKind | null>(null);
    // Route-level navigation IO (not business logic): trigger the load once per id.
    const loadedIdRef = useRef<string | null>(null);
    useEffect(() => {
        if (id === undefined || loadedIdRef.current === id) {
            return;
        }
        loadedIdRef.current = id;
        void state.load(id);
    }, [id, state]);

    if (snapshot.isLoading) {
        return (
            <View style={STYLES.centered}>
                <ActivityIndicator size="large" color={PaperInk.PROGRESS} />
            </View>
        );
    }

    if (snapshot.error != null) {
        return (
            <LoadFailureScreen
                message={LL.encounterScreen.loadFailed()}
                onRetry={() => {
                    if (id !== undefined) {
                        void state.load(id);
                    }
                }}
                onBack={() => Container.get(AppRouter).back()}
            />
        );
    }

    const lines = display.getLinesOf(snapshot.speechTurns);
    const patientName = display.getPatientName(snapshot.patientRank, snapshot.patientMemorableLabel);
    const voiceHistory =
        snapshot.voiceHistory === null ? null : voiceHistoryFormatter.getViewOf(patientName, snapshot.voiceHistory);
    const patientId = snapshot.encounter?.getPatientId() ?? null;

    return (
        <EncounterScreen
            patientName={patientName}
            patientKey={patientId ?? patientName}
            title={snapshot.encounter === null ? '' : display.getTitleOf(snapshot.encounter.getCreatedAt())}
            duration={display.getDurationOf(snapshot.encounter?.getTotalDuration() ?? 0)}
            rank={display.getRankOf(snapshot.rank)}
            lines={lines}
            timingNote={display.getTimingNoteOf(lines)}
            timeline={display.getSpeakerTimelineOf(snapshot.speechTurns, snapshot.encounter?.getTotalDuration() ?? 0)}
            voice={voiceReadingBuilder.build(
                snapshot.prosody,
                snapshot.queueStatus !== EncounterProcessingStatusKind.Transcribed,
            )}
            voiceHistory={voiceHistory}
            selectedVoiceKind={selectedVoiceKind}
            onOpenVoiceHistory={
                patientId === null || id === undefined
                    ? undefined
                    : () => Container.get(AppRouter).push(`/main/voice-history/${patientId}?encounterId=${id}`)
            }
            onSelectVoiceChange={setSelectedVoiceKind}
            onCloseVoiceChange={() => setSelectedVoiceKind(null)}
            summary={display.getSummaryOf(snapshot.summary)}
            onGenerateSummary={id === undefined ? undefined : () => void state.requestSummaryNow(id)}
            onExport={
                snapshot.queueStatus === EncounterProcessingStatusKind.Transcribed && id !== undefined
                    ? () => Container.get(AppRouter).push(`/main/encounter-export/${id}`)
                    : undefined
            }
            recoveryNotice={
                snapshot.encounter === null ? null : display.getRecoveryNoticeOf(snapshot.encounter.getRecoveryStatus())
            }
            selectedTab={selectedTab}
            onSelectTab={(tab) => {
                setSelectedVoiceKind(null);
                setSelectedTab(tab);
            }}
            onBack={() => Container.get(AppRouter).back()}
        />
    );
}

export default observer(EncounterRoute);

const STYLES = StyleSheet.create({
    centered: { alignItems: 'center', backgroundColor: PaperInk.PAPER, flex: 1, justifyContent: 'center' },
});
