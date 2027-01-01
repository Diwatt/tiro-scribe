import { observer } from '@legendapp/state/react';
import { useLocalSearchParams } from 'expo-router';
import type React from 'react';
import { useEffect, useRef } from 'react';
import { Container } from '@/Core/Container';
import { EncounterScreen } from '@/Screen/Encounter/Sheet/EncounterScreen';
import { ScreenLoadFrame } from '@/Screen/ScreenLoadFrame';
import { EncounterTab } from '@/ViewModel/Encounter/Sheet/Value/EncounterTab';
import { EncounterSheetState } from '@/ViewModel/Encounter/Sheet/EncounterSheetState';

/**
 * Encounter screen – the detail of one encounter; param: id.
 */
function EncounterRoute(): React.JSX.Element {
    const { id, focusStartMs, isSummaryOpen } = useLocalSearchParams<{
        id?: string;
        focusStartMs?: string;
        isSummaryOpen?: string;
    }>();
    const state = Container.get(EncounterSheetState);
    const load = state.view$.get();
    const selectedTab = state.selectedTab$.get();
    const selectedVoiceKind = state.selectedVoiceKind$.get();
    // Route-level navigation IO (not business logic): trigger the load once per id.
    const loadedIdRef = useRef<string | null>(null);
    useEffect(() => {
        if (id === undefined || loadedIdRef.current === id) {
            return;
        }
        loadedIdRef.current = id;
        void state.load(id, Number(focusStartMs));
        if (isSummaryOpen === 'true') {
            state.selectTab(EncounterTab.Summary);
        }

        return () => {
            state.dispose();
        };
    }, [id, focusStartMs, isSummaryOpen, state]);

    return (
        <ScreenLoadFrame load={load} onRetry={() => void state.retry()} onBack={() => state.goBack()}>
            {(view) => (
                <EncounterScreen
                    view={view}
                    selectedTab={selectedTab}
                    selectedVoiceKind={selectedVoiceKind}
                    onSelectTab={(tab) => state.selectTab(tab)}
                    onSelectVoiceKind={(kind) => state.selectVoiceKind(kind)}
                    onCloseVoiceChange={() => state.closeVoiceChange()}
                    onOpenVoiceHistory={() => state.openVoiceHistory()}
                    onOpenVoiceMoment={(startMs) => state.openVoiceMoment(startMs)}
                    onOpenPatient={() => state.openPatient()}
                    onOpenProgressLine={(line) => state.openProgressLine(line)}
                    onGenerateSummary={() => void state.requestSummaryNow()}
                    onExport={() => state.openExport()}
                    onOpenNotes={() => state.openNotes()}
                    onBack={() => state.goBack()}
                />
            )}
        </ScreenLoadFrame>
    );
}

export default observer(EncounterRoute);
