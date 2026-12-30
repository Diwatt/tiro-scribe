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
                    closestPatientName={view.closestPatientName}
                    pseudonym={view.pseudonym}
                    isProvisional={view.isProvisional}
                    isSelectorOpen={state.isSelectorOpen$.get()}
                    query={state.query$.get()}
                    patients={state.getAssignablePatients()}
                    isNameZoneOpen={state.isNameZoneOpen$.get()}
                    proposals={state.proposals$.get()}
                    isGenerating={state.isGenerating$.get()}
                    selectedProposal={state.selectedProposal$.get()}
                    freeName={state.freeName$.get()}
                    chosenName={state.getChosenName()}
                    isBusy={state.isBusy$.get()}
                    error={state.error$.get()}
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
