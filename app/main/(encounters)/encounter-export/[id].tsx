/**
 * Encounter export sheet route – format and sections, then the system share; param: id.
 */

import { observer } from '@legendapp/state/react';
import { useLocalSearchParams } from 'expo-router';
import type React from 'react';
import { useEffect, useRef } from 'react';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { ExportSheet } from '@/Screen/Encounter/Detail/ExportSheet';
import { EncounterExportState } from '@/ViewModel/Encounter/Export/EncounterExportState';

const EncounterExportRoute = observer(function EncounterExportRoute(): React.JSX.Element {
    const { id } = useLocalSearchParams<{ id?: string }>();
    const state = Container.get(EncounterExportState);
    // Route-level navigation IO (not business logic): load the routed encounter once.
    const loadedIdRef = useRef<string | null>(null);

    useEffect(() => {
        if (id === undefined || loadedIdRef.current === id) {
            return;
        }
        loadedIdRef.current = id;
        void state.load(id);
    }, [id, state]);

    return (
        <ExportSheet
            format={state.format$.get()}
            isTranscriptAvailable={state.isTranscriptAvailable$.get()}
            isSummaryAvailable={state.isSummaryAvailable$.get()}
            hasTranscript={state.hasTranscript$.get()}
            hasSummary={state.hasSummary$.get()}
            hasMetadata={state.hasMetadata$.get()}
            isBusy={state.isBusy$.get()}
            error={state.error$.get()}
            onFormatChange={(format) => state.selectFormat(format)}
            onTranscriptChange={(isOn) => state.setHasTranscript(isOn)}
            onSummaryChange={(isOn) => state.setHasSummary(isOn)}
            onMetadataChange={(isOn) => state.setHasMetadata(isOn)}
            onShare={() => void state.share()}
            onClose={() => Container.get(AppRouter).back()}
        />
    );
});

export default EncounterExportRoute;
