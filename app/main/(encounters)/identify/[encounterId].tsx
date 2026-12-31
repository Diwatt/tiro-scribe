import { observer } from '@legendapp/state/react';
import { useLocalSearchParams } from 'expo-router';
import type React from 'react';
import { useEffect } from 'react';
import { Container } from '@/Core/Container';
import { VoiceIdentificationScreen } from '@/Screen/Encounter/Identify/VoiceIdentificationScreen';
import { ScreenLoadFrame } from '@/Screen/ScreenLoadFrame';
import { VoiceIdentificationState } from '@/ViewModel/Voice/Identification/VoiceIdentificationState';

/**
 * Voice identification route – identify a provisional voice or name the first
 * subject; param: encounterId.
 */
function VoiceIdentificationRoute(): React.JSX.Element {
    const { encounterId } = useLocalSearchParams<{ encounterId?: string }>();
    const state = Container.get(VoiceIdentificationState);
    const load = state.view$.get();
    const isSelectorOpen = state.isSelectorOpen$.get();
    const query = state.query$.get();
    const closestPatient = state.getClosestPatient();
    const patients = state.getAssignablePatients();
    const isNameZoneOpen = state.isNameZoneOpen$.get();
    const proposals = state.proposals$.get();
    const isGenerating = state.isGenerating$.get();
    const selectedProposal = state.selectedProposal$.get();
    const freeName = state.freeName$.get();
    const chosenName = state.getChosenName();
    const isBusy = state.isBusy$.get();
    const error = state.error$.get();

    useEffect(() => {
        if (encounterId === undefined) {
            return;
        }
        void state.load(encounterId);

        return () => state.dispose();
    }, [encounterId, state]);

    return (
        <ScreenLoadFrame load={load} onRetry={() => void state.retry()} onBack={() => state.goBack()}>
            {(view) => (
                <VoiceIdentificationScreen
                    encounterTitle={view.encounterTitle}
                    durationLabel={view.durationLabel}
                    summaryParagraphs={view.summaryParagraphs}
                    closestPatient={closestPatient}
                    closestPatientName={view.closestPatientName}
                    pseudonym={view.pseudonym}
                    isProvisional={view.isProvisional}
                    isSelectorOpen={isSelectorOpen}
                    query={query}
                    patients={patients}
                    isNameZoneOpen={isNameZoneOpen}
                    proposals={proposals}
                    isGenerating={isGenerating}
                    selectedProposal={selectedProposal}
                    freeName={freeName}
                    chosenName={chosenName}
                    isBusy={isBusy}
                    error={error}
                    onBack={() => state.goBack()}
                    onAssignToClosest={() => void state.assignToClosest()}
                    onChooseOtherSubject={() => void state.openSelector()}
                    onSelectSubject={(patientId) => void state.assignToPatient(patientId)}
                    onCloseSubjectSelector={() => state.closeSelector()}
                    onSubjectQueryChange={(nextQuery) => state.setQuery(nextQuery)}
                    onOpenNameZone={() => void state.openNameZone()}
                    onSelectProposal={(name) => state.selectProposal(name)}
                    onFreeNameChange={(value) => state.setFreeName(value)}
                    onRegenerateNames={() => void state.suggestNames()}
                    onUseName={() => void state.saveName()}
                    onKeepPseudonym={() => state.keepPseudonym()}
                />
            )}
        </ScreenLoadFrame>
    );
}

export default observer(VoiceIdentificationRoute);
