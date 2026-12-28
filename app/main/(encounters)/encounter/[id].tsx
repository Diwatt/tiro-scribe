import { observer } from '@legendapp/state/react';
import { useLocalSearchParams } from 'expo-router';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { useLocalization } from '@/Localization';
import { EncounterProcessingStatusKind, type ProsodyMeasureKind } from '@/Pipeline';
import { EncounterScreen } from '@/Screen/Encounter/Detail/EncounterScreen';
import { LoadFailureScreen } from '@/Screen/LoadFailureScreen';
import { EncounterScreenState } from '@/State/Encounter/EncounterScreenState';
import { PaperInk } from '@/theme/PaperInk';
import {
    EncounterScreenFormatter,
    EncounterTab,
    PatientFormatter,
    SpeakerTalkTimeline,
    VoiceHistoryFormatter,
    VoiceReadingBuilder,
} from '@/ViewData';

/**
 * Encounter screen – the fiche for one encounter; param: id.
 */
function EncounterRoute(): React.JSX.Element {
    const { LL } = useLocalization();
    const { id, focusStartMs } = useLocalSearchParams<{ id?: string; focusStartMs?: string }>();
    const state = Container.get(EncounterScreenState);
    const display = Container.get(EncounterScreenFormatter);
    const patientFormatter = Container.get(PatientFormatter);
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

    const lines = display.getLines(snapshot.speechTurns);
    // Number() turns an absent or unreadable parameter into NaN: no focus line.
    const focusLineId = display.getFocusLineId(lines, Number(focusStartMs));
    const patientName = patientFormatter.getDisplayName(snapshot.patientRank, snapshot.patientMemorableLabel);
    const voiceHistory =
        snapshot.voiceHistory === null ? null : voiceHistoryFormatter.getView(patientName, snapshot.voiceHistory);
    const patientId = snapshot.encounter?.getPatientId() ?? null;

    return (
        <EncounterScreen
            patientName={patientName}
            patientKey={patientId ?? patientName}
            title={snapshot.encounter === null ? '' : display.getTitle(snapshot.encounter.getCreatedAt())}
            duration={display.getDuration(snapshot.encounter?.getTotalDuration() ?? 0)}
            rank={display.getRank(snapshot.rank)}
            lines={lines}
            timingNote={display.getTimingNote(lines)}
            timeline={SpeakerTalkTimeline.of(snapshot.speechTurns, snapshot.encounter?.getTotalDuration() ?? 0)}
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
            summary={display.getSummary(snapshot.summary)}
            onGenerateSummary={id === undefined ? undefined : () => void state.requestSummaryNow(id)}
            onExport={
                snapshot.queueStatus === EncounterProcessingStatusKind.Transcribed && id !== undefined
                    ? () => Container.get(AppRouter).push(`/main/encounter-export/${id}`)
                    : undefined
            }
            recoveryNotice={
                snapshot.encounter === null ? null : display.getRecoveryNotice(snapshot.encounter.getRecoveryStatus())
            }
            selectedTab={selectedTab}
            focusLineId={focusLineId}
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
